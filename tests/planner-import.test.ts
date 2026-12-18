import { expect, test } from "bun:test";
import { mkdtemp, readFile, unlink, rmdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildSnapshot, publish } from "../scripts/ingest-planner";
import lock from "../scripts/planner-sources.lock.json";
import {
  parsePlannerGems,
  parsePlannerTree,
  parsePlannerWeapons,
} from "../src/server/game-data/planner-import";
import coverage from "../src/lib/ascendancy-coverage.json";
import { catalogueVersion } from "../src/lib/build-catalogue";

const tree = JSON.stringify({
  classes: [
    {
      name: "Monk",
      ascendancies: [
        { name: "Invoker", id: "Monk2" },
        { name: "Missing", id: "Other" },
      ],
    },
  ],
  nodes: {
    "15": { id: "InvokerStart", ascendancyId: "Monk2", isAscendancyStart: true, out: ["16"] },
    "16": {
      id: "One",
      ascendancyId: "Monk2",
      stats: ["test"],
      variantEffects: [{ effect: 1, grantedSkill: { typeLine: "Skill" } }],
    },
  },
});
const gems =
  'return {\n\t["shared"] = {name="A",gameId="one",tags={support=true}},\n\t["shared"] = {name="B",gameId="two",tags={grants_active_skill=true,support=true}},\n}';
const weapon = (id: string) =>
  'return function(itemBases)\nitemBases["Metadata/Items/Weapons/' +
  id +
  '"] = { name="Wrapped Quarterstaff",type="Staff",subType="Warstaff",req={dex=12},weapon={CritChanceBase=5}, }\nend';
test("pinned manifest agrees with the reviewed tree and catalogue", () => {
  expect(lock.treeCommit).toBe(coverage.commit);
  expect(lock.treeRevision).toBe(coverage.revision);
  expect(lock.pobCommit).toBe(catalogueVersion.pob);
  expect(lock.patch).toBe(catalogueVersion.patch);
  expect(lock.counts.namedAscendancies).toBe(coverage.rows.length);
  expect(lock.counts.directAscendancyNodes).toBe(coverage.rows.reduce((n, r) => n + r.count, 0));
  expect(lock.missingDirectNodes).toEqual(coverage.rows.filter((r) => !r.count).map((r) => r.id));
});
test("preserves graph edges, variants and missing branches", () => {
  const parsed = parsePlannerTree(tree);
  expect(parsed.nodes[0].out).toEqual(["16"]);
  expect(parsed.nodes[1].variantEffects?.[0].grantedSkill?.typeLine).toBe("Skill");
  expect(parsed.ascendancies.map((a) => a.directNodes)).toEqual([2, 0]);
  expect(() => parsePlannerTree(tree.replace('"Monk2"', '"Unknown"'))).toThrow();
});
test("distinguishes source aliases from duplicate game IDs and rejects executable input", () => {
  expect(parsePlannerGems(gems).map((g) => g.gameId)).toEqual(["one", "two"]);
  expect(() => parsePlannerGems(gems.replace('"two"', '"one"'))).toThrow("Duplicate");
  expect(() => parsePlannerGems(gems.replace('name="B"', "name=run()"))).toThrow();
  expect(() => parsePlannerGems(gems + "\nrun()")).toThrow();
});
test("staff subtype survives and unknown stats are not fabricated", () => {
  const [base] = parsePlannerWeapons("staff.lua", weapon("staff")).weapons;
  expect(base.subType).toBe("Warstaff");
  expect(base.req).toEqual({ dex: 12 });
  expect(() =>
    parsePlannerWeapons("staff.lua", weapon("staff").replace("dex=12", "dex=12,dex=20")),
  ).toThrow();
});
test("source drift or output corruption leaves the last verified snapshot intact", async () => {
  const files = Object.fromEntries(lock.sources.map(({ file }) => [file, weapon(file)]));
  files["tree.json"] = tree;
  files["Gems.lua"] = gems;
  const good = buildSnapshot(files);
  const drift = buildSnapshot({ ...files, "Gems.lua": gems + "\n" });
  const dir = await mkdtemp(join(tmpdir(), "planner-"));
  const file = join(dir, "snapshot.json");
  try {
    await publish(good, good.manifest, file);
    await expect(publish(drift, good.manifest, file)).rejects.toThrow("lock");
    await expect(publish({ ...good, content: "bad" }, good.manifest, file)).rejects.toThrow("lock");
    expect(await readFile(file, "utf8")).toBe(good.content);
  } finally {
    await unlink(file);
    await rmdir(dir);
  }
});
