import { readFile, mkdir, unlink, open } from "node:fs/promises";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import reviewed from "./planner-sources.lock.json";
import { atomic, hash, ingest, publish, type Pins } from "./ingest-planner";
import { catalogueVersion } from "../src/lib/build-catalogue";
import coverage from "../src/lib/ascendancy-coverage.json";
import type { MechanicsData } from "../src/server/game-data/planner-search";

type Manifest = Awaited<ReturnType<typeof ingest>>["manifest"];
const root = "data/planner",
  staging = root + "/staging",
  lockPath = "scripts/planner-sources.lock.json";
const sha = z.string().regex(/^[a-f0-9]{40}$/);
const upstream = z.object({
  sha,
  commit: z.object({ tree: z.object({ sha }), message: z.string() }),
});
export const pinsSchema = z.object({
  patch: z.string().regex(/^\d+\.\d+\.\d+[a-z]?(?:-r\d+)?$/),
  treeCommit: sha,
  treeRevision: sha,
  pobCommit: sha,
});
const digest = z.string().regex(/^[a-f0-9]{64}$/);
export function detect(tree: unknown, pob: unknown) {
  const t = upstream.parse(tree),
    p = upstream.parse(pob);
  const version = t.commit.message.match(/^v?(\d+\.\d+\.\d+[a-z]?)\b/i)?.[1];
  return {
    patchHint: version,
    treeCommit: t.sha,
    treeRevision: t.commit.tree.sha,
    pobCommit: p.sha,
    treeChanged: t.sha !== reviewed.treeCommit || t.commit.tree.sha !== reviewed.treeRevision,
    pobChanged: p.sha !== reviewed.pobCommit,
  };
}
async function latest() {
  async function head(path: string) {
    const response = await fetch("https://api.github.com/repos/" + path, {
      headers: { "User-Agent": "exile-atlas-planner" },
      signal: AbortSignal.timeout(20000),
      redirect: "error",
    });
    if (!response.ok) throw Error("GitHub HTTP " + response.status + " for " + path);
    return response.json();
  }
  const [tree, pob] = await Promise.all([
    head("grindinggear/poe2-skilltree-export/commits/main"),
    head("PathOfBuildingCommunity/PathOfBuilding-PoE2/commits/HEAD"),
  ]);
  return detect(tree, pob);
}
export function changes<T>(before: T[], after: T[], key: (x: T) => string) {
  const a = new Map(before.map((x) => [key(x), x])),
    b = new Map(after.map((x) => [key(x), x]));
  return {
    added: [...b.keys()].filter((k) => !a.has(k)),
    removed: [...a.keys()].filter((k) => !b.has(k)),
    changed: [...a.keys()].filter((k) => b.has(k) && !isDeepStrictEqual(a.get(k), b.get(k))),
  };
}
function compare(old: MechanicsData, next: MechanicsData, manifest: Manifest) {
  const deltas = Object.entries(reviewed.counts).map(([name, count]) => ({
    name,
    before: count,
    after: manifest.counts[name as keyof typeof reviewed.counts],
    delta: manifest.counts[name as keyof typeof reviewed.counts] - count,
  }));
  const records = {
    ascendancies: changes(old.ascendancies, next.ascendancies, (x) => x.id),
    passives: changes(old.nodes, next.nodes, (x) => x.hash),
    gems: changes(old.gems, next.gems, (x) => x.gameId),
    effects: changes(old.effects, next.effects, (x) => x.id),
    weapons: changes(old.weapons, next.weapons, (x) => x.id),
  };
  const warnings = ({ diagnostics, missingDirectNodes, rejected }: Manifest) => ({
    diagnostics,
    missingDirectNodes,
    rejected,
  });
  return {
    baseline: reviewed.snapshotSha256,
    candidate: manifest.snapshotSha256,
    changedFiles: manifest.sources
      .filter((s) => !reviewed.sources.some((r) => r.file === s.file && r.sha256 === s.sha256))
      .map((s) => s.file),
    deltas,
    records,
    previous: warnings(reviewed),
    current: warnings(manifest),
  };
}
async function baseline() {
  const before = await readFile(root + "/" + reviewed.patch + "/snapshot.json", "utf8");
  if (hash(before) !== reviewed.snapshotSha256)
    throw Error("Restore the reviewed snapshot with planner:ingest");
  return JSON.parse(before) as MechanicsData;
}
const json = (v: unknown) => JSON.stringify(v, null, 2) + "\n";
const cache = (pins: Pins) => staging + "/sources-" + pins.treeCommit + "-" + pins.pobCommit;
async function stage(pins: Pins, offline: boolean) {
  const old = await baseline();
  await mkdir(staging, { recursive: true });
  const result = await ingest(pins, offline ? root + "/" + reviewed.patch : cache(pins), offline);
  const id = result.manifest.snapshotSha256;
  const report = compare(old, JSON.parse(result.content), result.manifest);
  const dir = staging + "/" + id;
  await mkdir(dir, { recursive: true });
  await atomic(dir + "/snapshot.json", result.content);
  await atomic(dir + "/candidate.lock.json", json(result.manifest));
  await atomic(dir + "/diff.json", json(report));
  console.log("Staged", id, "in", dir, "changed source files", report.changedFiles);
  console.table(report.deltas.filter((x) => x.delta));
  console.table(
    Object.entries(report.records).map(([kind, r]) => ({
      kind,
      added: r.added.length,
      removed: r.removed.length,
      changed: r.changed.length,
    })),
  );
  console.log(
    "Review diff.json and candidate.lock.json, then run bun run planner:patch verify " + id,
  );
  return id;
}

export function assertReviewedPins(pins: Pins) {
  if (
    pins.treeCommit !== coverage.commit ||
    pins.treeRevision !== coverage.revision ||
    pins.pobCommit !== catalogueVersion.pob ||
    pins.patch !== catalogueVersion.patch
  )
    throw Error("Review and refresh the ascendancy and catalogue pins before promotion");
}
export function checkCandidate(id: string, content: string, manifest: Manifest, base: string) {
  digest.parse(id);
  if (base !== reviewed.snapshotSha256) throw Error("Stale comparison, stage again");
  const { snapshotSha256, ...expected } = manifest;
  if (
    hash(content) !== id ||
    snapshotSha256 !== id ||
    !isDeepStrictEqual(JSON.parse(content).metadata, expected)
  )
    throw Error("Candidate or manifest changed");
  return pinsSchema.parse(manifest);
}
async function readCandidate(id: string) {
  const dir = staging + "/" + digest.parse(id);
  const content = await readFile(dir + "/snapshot.json", "utf8");
  const manifest = JSON.parse(await readFile(dir + "/candidate.lock.json", "utf8")) as Manifest;
  const diff = JSON.parse(await readFile(dir + "/diff.json", "utf8"));
  const pins = checkCandidate(id, content, manifest, diff.baseline);
  if (!isDeepStrictEqual(diff, compare(await baseline(), JSON.parse(content), manifest)))
    throw Error("Coverage report changed, stage again");
  return { content, manifest, pins };
}
async function regression(id: string) {
  const candidate = await readCandidate(id);
  const suites = ["", "-search", "-evidence", "-compatibility", "-discovery"].map((name) => [
    "run",
    "scripts/verify-planner" + name + ".ts",
    id,
  ]);
  suites.push([
    "test",
    "tests/planner-selection.test.ts",
    "tests/planner-ranking.test.ts",
    "tests/planner-discovery.test.ts",
  ]);
  for (const args of suites) {
    const child = Bun.spawn([process.execPath, ...args], { stdout: "inherit", stderr: "inherit" });
    if ((await child.exited) !== 0) throw Error("Regression failed: " + args.join(" "));
  }
  console.log("Verified candidate", id);
  return candidate;
}
export async function installCandidate(
  rebuilt: Awaited<ReturnType<typeof ingest>>,
  manifest: Manifest,
  dir: string,
  lockFile: string,
) {
  const pins = pinsSchema.parse(manifest);
  if (pins.patch === reviewed.patch)
    throw Error("Use a new reviewed patch or revision label to preserve the active snapshot");
  if (!isDeepStrictEqual(rebuilt.manifest, manifest))
    throw Error("Staged sources changed, stage again");
  if (!isDeepStrictEqual(JSON.parse(await readFile(lockFile, "utf8")), reviewed))
    throw Error("Active lock changed, stage again");
  await publish(rebuilt, manifest, dir + "/" + pins.patch + "/snapshot.json");
  await atomic(lockFile, json(manifest));
}
async function promote(id: string) {
  const guard = await open(root + "/promotion.lock", "wx");
  try {
    const { pins, manifest, content } = await regression(id);
    if (id === reviewed.snapshotSha256) {
      console.log("Already active");
      return;
    }
    assertReviewedPins(pins);
    const tree = JSON.parse(content) as MechanicsData;
    if (
      !isDeepStrictEqual(
        tree.ascendancies.map((a) => [a.id, a.directNodes]),
        coverage.rows.map((a) => [a.id, a.count]),
      )
    )
      throw Error("Review per-ascendancy coverage before promotion");
    const rebuilt = await ingest(pins, cache(pins), true);
    await installCandidate(rebuilt, manifest, root, lockPath);
    console.log("Promoted", id, "Rebuild and restart the app to load the reviewed lock.");
  } finally {
    await guard.close();
    await unlink(root + "/promotion.lock");
  }
}
async function main([action, value, ...extra]: string[]) {
  if (extra.length) throw Error("Unexpected arguments");
  if (action === "check" && !value) {
    console.log(await latest());
    return;
  }
  if (action === "stage" || action === "refresh") {
    if (action === "refresh" && value) throw Error("Use stage for manual patch labels");
    if (value === "--offline") return stage(reviewed, true);
    const current = await latest();
    if (action === "refresh" && !current.treeChanged && !current.pobChanged) {
      console.log("Planner sources are current");
      return;
    }
    const pins = pinsSchema.parse({ ...current, patch: value ?? current.patchHint });
    console.log(pins);
    const id = await stage(pins, false);
    if (action === "refresh") await regression(id);
    return;
  }
  if (action === "verify" && value) return regression(value);
  if (action === "promote" && value) return promote(digest.parse(value));
  throw Error(
    "Usage: planner:patch check | refresh | stage [patch or --offline] | verify <sha256> | promote <sha256>",
  );
}
if (import.meta.main) await main(process.argv.slice(2));
