import { test, expect } from "bun:test";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mkdtemp, writeFile, unlink, rmdir } from "node:fs/promises";
import { indexMechanics, type MechanicsData } from "../src/server/game-data/planner-search";
import { verifiedIndex, createKnowledgeLoader } from "../src/server/game-data/planner-knowledge";
import { GET } from "../src/app/api/planner-search/route";
import lock from "../scripts/planner-sources.lock.json";

const primary = {
  file: "act_int.lua",
  id: "Magic",
  name: "Frost Wave",
  skillTypes: ["Spell", "Cold"],
  support: false,
  levels: {},
  statSets: [{ index: 1, label: "First", stats: { "1": "frost_wave_radius" } }],
  minionSkillTypes: null,
  weaponTypes: null,
  requireSkillTypes: null,
  excludeSkillTypes: null,
  addSkillTypes: null,
};
const secondary = {
  ...primary,
  id: "Bonus",
  file: "sup_int.lua",
  hidden: true,
  support: true,
  requireSkillTypes: ["Hit", "Cold", "AND"],
  excludeSkillTypes: ["Melee"],
  addSkillTypes: ["Lightning"],
};
const gem = {
  key: "shared",
  gameId: "gem-A",
  grantedEffectId: "Magic",
  name: "Frost Wave",
  tags: { cold: true, fire: false },
  additionalStatSets: [],
  additionalEffects: ["Bonus", "Unknown"],
  unresolved: ["Unknown"],
  ranks: [],
};
const fixture: MechanicsData = {
  classes: [{ name: "Witch" }, { name: "Monk" }],
  ascendancies: [
    { id: "Witch2", name: "Blood Mage", base: "Witch", classIndex: 0, directNodes: 1 },
    { id: "Monk1", name: "Invoker", base: "Monk", classIndex: 1, directNodes: 1 },
    { id: "Witch3b", name: "Abyssal Lich", base: "Witch", classIndex: 0, directNodes: 0 },
  ],
  nodes: [
    {
      hash: "23",
      id: "one",
      name: "Cold power",
      ascendancyId: "Witch2",
      stats: ["Increased [Spell] damage"],
      isNotable: true,
    },
    {
      hash: "24",
      id: "two",
      name: "Power",
      ascendancyId: "Monk1",
      variantEffects: [{ stats: ["Cold damage"] }],
    },
  ],
  weapons: [
    { id: "s", name: "Staff", type: "Staff", subType: "Warstaff", file: "staff.lua" },
    { id: "hidden", name: "Staff", type: "Staff", file: "staff.lua", hidden: true },
  ],
  effects: [primary, secondary],
  gems: [gem, { ...gem, gameId: "gem-B" }],
};
const search = indexMechanics(fixture);
test("all words must match and class and ascendancy filters intersect", () => {
  expect(search({ q: "cold DAMAGE", kind: "passive" }).total).toBe(2);
  expect(
    search({ q: "damage", class: "witch", ascendancy: "Blood Mage", tag: "notable" }).results[0],
  ).toMatchObject({ id: "one", source: { file: "tree.json", revision: lock.treeCommit } });
  expect(search({ class: "Monk", ascendancy: "Witch2" }).total).toBe(0);
  expect(search({ id: "23" }).results[0].id).toBe("one");
  expect(search({ id: "Witch3b" }).results[0].gaps).toHaveLength(1);
});
test("ambiguous names remain distinct across pages and exact identifiers retain case", () => {
  const q = { kind: "gem", tag: "Cold", q: "Frost Wave", limit: 1 } as const;
  expect(search(q).total).toBe(2);
  expect(search(q).results[0].id).toBe("gem-A");
  expect(search({ ...q, offset: 1 }).results[0].id).toBe("gem-B");
  expect(search({ id: "gem-b" }).total).toBe(0);
  expect(search({ q: "gem-B" }).results[0].id).toBe("gem-B");
  expect(search({ tag: "fire" }).total).toBe(0);
});
test("linked effects retain conditions and provenance while hidden records stay out of standalone search", () => {
  expect(search({ id: "gem-A" }).results[0]).toMatchObject({
    source: { file: "Gems.lua", revision: lock.pobCommit },
    gaps: ["Unavailable secondary effect Unknown"],
    facts: {
      effects: [
        { source: { file: "act_int.lua" }, statSets: [{ index: 1, label: "First" }] },
        {
          id: "Bonus",
          hidden: true,
          requireSkillTypes: ["Hit", "Cold", "AND"],
          excludeSkillTypes: ["Melee"],
          addSkillTypes: ["Lightning"],
        },
      ],
    },
  });
  expect(search({ q: "frost_wave_radius", kind: "effect" }).total).toBe(1);
  expect(search({ id: "Bonus" }).total).toBe(0);
  expect(search({ tag: "warstaff" }).results.map((r) => r.id)).toEqual(["s"]);
  expect(search({ id: "hidden" }).total).toBe(0);
});
test("empty queries do not dump the snapshot and invalid requests fail before loading it", async () => {
  for (const q of ["", "  ", "!!!", "nonesuch"]) expect(search({ q }).total).toBe(0);
  for (const params of [
    "limit=21",
    "limit=0",
    "q=a&q=b",
    "unknown=1",
    "kind=typo",
    "offset=-1",
    "q=" + "a".repeat(161),
  ]) {
    const response = await GET(new Request("http://localhost/api/planner-search?" + params));
    expect(response.status).toBe(400);
  }
});
test("a stale digest fails closed and a replaced file cannot reuse a cached index", async () => {
  expect(() => verifiedIndex(Buffer.from("{}"))).toThrow("lock");
  const dir = await mkdtemp(join(tmpdir(), "knowledge-"));
  const file = join(dir, "snapshot.json");
  let calls = 0;
  const load = createKnowledgeLoader(file, (bytes) => {
    calls++;
    if (bytes.toString() !== "valid") throw new Error("stale");
    return search;
  });
  try {
    await writeFile(file, "valid");
    await Promise.all([load(), load()]);
    expect(calls).toBe(1);
    await writeFile(file, "corrupt");
    await expect(load()).rejects.toThrow("stale");
    await writeFile(file, "valid");
    expect(await load()).toBe(search);
    expect(calls).toBe(3);
  } finally {
    await unlink(file);
    await rmdir(dir);
  }
});
