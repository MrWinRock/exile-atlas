import { expect, test } from "bun:test";
import reviewed from "../scripts/planner-sources.lock.json";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  installCandidate,
  changes,
  detect,
  pinsSchema,
  checkCandidate,
  assertReviewedPins,
} from "../scripts/planner-patch";
import { hash } from "../scripts/ingest-planner";
import { parseEffects } from "../src/server/game-data/planner-effects";

const commit = (sha: string) => ({
  sha,
  commit: { tree: { sha: reviewed.treeRevision }, message: "1.0.0 preview" },
});
test("distinguish a PoB update from a tree release and reject unpinned refs", () => {
  expect(detect(commit(reviewed.treeCommit), commit(reviewed.pobCommit))).toMatchObject({
    treeChanged: false,
    pobChanged: false,
    patchHint: "1.0.0",
  });
  expect(detect(commit(reviewed.treeCommit), commit("a".repeat(40)))).toMatchObject({
    treeChanged: false,
    pobChanged: true,
  });
  expect(detect(commit("b".repeat(40)), commit(reviewed.pobCommit)).treeChanged).toBe(true);
  expect(() => detect(commit("main"), commit("HEAD"))).toThrow();
  for (const patch of ["../latest", "..", "1.0.0/../../src", ""])
    expect(pinsSchema.safeParse({ ...reviewed, patch }).success).toBe(false);
});
test("equal totals still reveal additions, removals and effect changes", () => {
  expect(
    changes(
      [
        { id: "a", n: 0 },
        { id: "b", n: 1 },
      ],
      [
        { id: "b", n: 2 },
        { id: "c", n: 0 },
      ],
      (r) => r.id,
    ),
  ).toEqual({ added: ["c"], removed: ["a"], changed: ["b"] });
});
test("bind the candidate, report baseline, metadata and reviewed pins", () => {
  const { snapshotSha256: base, ...metadata } = reviewed;
  const content = JSON.stringify({ metadata });
  const id = hash(content);
  const manifest = { ...metadata, snapshotSha256: id };
  const pins = checkCandidate(id, content, manifest, base);
  assertReviewedPins(pins);
  expect(() => assertReviewedPins({ ...pins, pobCommit: "b".repeat(40) })).toThrow();
  expect(() => checkCandidate(id, content + " ", manifest, base)).toThrow();
  expect(() => checkCandidate(id, content, manifest, "stale")).toThrow();
  expect(() => checkCandidate(id, content, { ...manifest, patch: "9.9.9" }, base)).toThrow();
});
test("read annotated grant flags without accepting Lua expressions", () => {
  const fixture = (flag: string) =>
    'skills["Test"] = {\n\tname = "Test",\n\tfromItem = ' +
    flag +
    ", -- granted by X\n\tfromTree = false, -- passive\n\tlevels = { [1] = { levelRequirement = 1 }, },\n}";
  expect(parseEffects("example", fixture("true"))[0]).toMatchObject({
    fromItem: true,
    fromTree: false,
  });
  expect(() => parseEffects("example", fixture("true or run()"))).toThrow();
});
test("failed publication leaves the active lock intact and successful installation writes the versioned snapshot", async () => {
  const dir = await mkdtemp(join(tmpdir(), "planner-patch-"));
  try {
    const file = join(dir, "reviewed.json");
    await writeFile(file, JSON.stringify(reviewed));
    const content = "example";
    const manifest = {
      ...reviewed,
      patch: reviewed.patch.replace(/-r\d+$/, "") + "-r2468",
      snapshotSha256: hash(content),
    };
    const rebuilt = { manifest, content };
    await expect(
      installCandidate({ ...rebuilt, content: "modified" }, manifest, dir, file),
    ).rejects.toThrow();
    expect(JSON.parse(await readFile(file, "utf8"))).toEqual(reviewed);
    await expect(
      installCandidate({ ...rebuilt, manifest: reviewed }, reviewed, dir, file),
    ).rejects.toThrow();
    await installCandidate(rebuilt, manifest, dir, file);
    expect(JSON.parse(await readFile(file, "utf8"))).toEqual(manifest);
    expect(await readFile(join(dir, manifest.patch, "snapshot.json"), "utf8")).toBe(content);
    await expect(installCandidate(rebuilt, manifest, dir, file)).rejects.toThrow(
      "Active lock changed",
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
