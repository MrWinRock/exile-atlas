import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile, rename, unlink } from "node:fs/promises";
import { dirname } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { joinEffects, parseEffects } from "../src/server/game-data/planner-effects";
import reviewed from "./planner-sources.lock.json";
import {
  parsePlannerTree,
  parsePlannerGems,
  parsePlannerWeapons,
} from "../src/server/game-data/planner-import";

export const effectFiles = [
  "act_dex",
  "act_str",
  "act_int",
  "sup_dex",
  "sup_str",
  "sup_int",
  "other",
  "minion",
].map((name) => name + ".lua");
export type Pins = Pick<typeof reviewed, "treeCommit" | "treeRevision" | "patch" | "pobCommit">;
function sourceList(pins: Pins) {
  const pob =
    "https://raw.githubusercontent.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/" +
    pins.pobCommit +
    "/src/Data/";
  const sources: Record<string, string> = {
    "tree.json":
      "https://raw.githubusercontent.com/grindinggear/poe2-skilltree-export/" +
      pins.treeCommit +
      "/data.json",
    "Gems.lua": pob + "Gems.lua",
  };
  for (const type of [
    "axe",
    "bow",
    "claw",
    "crossbow",
    "dagger",
    "flail",
    "mace",
    "sceptre",
    "spear",
    "staff",
    "sword",
    "talisman",
    "wand",
  ])
    sources[type + ".lua"] = pob + "Bases/" + type + ".lua";
  for (const file of effectFiles) sources[file] = pob + "Skills/" + file;
  return sources;
}
export const hash = (s: string) => createHash("sha256").update(s).digest("hex");
const folder = "data/planner/" + reviewed.patch;
const lock = "scripts/planner-sources.lock.json";
export async function atomic(file: string, content: string) {
  await mkdir(dirname(file), { recursive: true });
  const tmp = file + "." + randomUUID() + ".tmp";
  try {
    await writeFile(tmp, content);
    await rename(tmp, file);
  } finally {
    await unlink(tmp).catch(() => {});
  }
}

export function buildSnapshot(files: Record<string, string>, pins: Pins = reviewed) {
  const sources = sourceList(pins);
  const tree = parsePlannerTree(files["tree.json"]);
  const { gems, effects, diagnostics, counts } = joinEffects(
    effectFiles.flatMap((file) => parseEffects(file, files[file])),
    parsePlannerGems(files["Gems.lua"]),
  );
  const bases = Object.keys(sources)
    .filter((k) => k.endsWith(".lua") && k !== "Gems.lua" && !effectFiles.includes(k))
    .map((file) => parsePlannerWeapons(file, files[file]));
  const weapons = bases.flatMap((b) => b.weapons);
  const rejected = bases.flatMap((b) => b.rejected);
  if (new Set(weapons.map((w) => w.id)).size !== weapons.length)
    throw new Error("Duplicate weapon across files");
  const metadata = {
    schema: 2,
    diagnostics,
    patch: pins.patch,
    treeCommit: pins.treeCommit,
    treeRevision: pins.treeRevision,
    pobCommit: pins.pobCommit,
    sources: Object.entries(sources).map(([file, url]) => ({
      file,
      url,
      sha256: hash(files[file]),
    })),
    counts: {
      ...counts,
      classes: tree.classes.length,
      namedAscendancies: tree.ascendancies.length,
      passives: tree.nodes.length,
      directAscendancyNodes: tree.ascendancies.reduce((n, r) => n + r.directNodes, 0),
      gems: gems.length,
      active: gems.filter((g) => g.tags.grants_active_skill).length,
      support: gems.filter((g) => g.tags.support).length,
      weapons: weapons.length,
      hiddenWeapons: weapons.filter((w) => w.hidden).length,
    },
    missingDirectNodes: tree.ascendancies.filter((a) => !a.directNodes).map((a) => a.id),
    rejected,
  };
  const content = JSON.stringify({ metadata, ...tree, gems, effects, weapons }) + "\n";
  return { content, manifest: { ...metadata, snapshotSha256: hash(content) } };
}

export async function publish(
  snapshot: ReturnType<typeof buildSnapshot>,
  expected: unknown,
  path: string,
) {
  if (
    !isDeepStrictEqual(snapshot.manifest, expected) ||
    hash(snapshot.content) !== snapshot.manifest.snapshotSha256
  )
    throw new Error("Snapshot differs from reviewed lock. Inspect a staged import.");
  await atomic(path, snapshot.content);
}
export async function ingest(pins: Pins, folder: string, offline: boolean) {
  const sources = sourceList(pins);
  const files: Record<string, string> = {};
  const entries = Object.entries(sources);
  for (let i = 0; i < entries.length; i += 4)
    await Promise.all(
      entries.slice(i, i + 4).map(async ([file, url]) => {
        const path = folder + "/raw/" + file;
        if (offline) {
          files[file] = await readFile(path, "utf8");
          return;
        }
        const response = await fetch(url, {
          redirect: "error",
          signal: AbortSignal.timeout(30000),
        });
        if (!response.ok) throw new Error(file + " HTTP " + response.status);
        const source = await response.text();
        await atomic(path, source);
        files[file] = source;
      }),
    );
  return buildSnapshot(files, pins);
}
async function main() {
  const args = process.argv.slice(2);
  if (args.some((a) => !["--stage", "--offline"].includes(a)))
    throw new Error("Use --stage or --offline");
  const snapshot = await ingest(reviewed, folder, args.includes("--offline"));
  const { counts, rejected, snapshotSha256 } = snapshot.manifest;
  if (args.includes("--stage")) {
    await atomic(
      folder + "/candidate.lock.json",
      JSON.stringify(snapshot.manifest, null, 2) + "\n",
    );
    await atomic(folder + "/candidate.json", snapshot.content);
  } else
    await publish(snapshot, JSON.parse(await readFile(lock, "utf8")), folder + "/snapshot.json");
  console.log(args.includes("--stage") ? "Staged" : "Verified", counts, rejected, snapshotSha256);
}
if (import.meta.main) await main();
