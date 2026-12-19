import { buildEvidence, maxEvidenceBytes } from "../src/server/game-data/planner-evidence";
import { GET as getPackage } from "../src/app/api/planner-evidence/route";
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
const request = {
  class: "Monk",
  ascendancy: "Invoker",
  weapon: "Warstaff",
  skill: "Frost Wave",
  focus: "cold",
  support: ["Cold Hits"],
};
const rank = { rank: 1, effectRank: 8, level: 26, pobAttributes: null, reviewedAttributes: null };
const active = { ...gem, tags: { cold: true, support: true }, ranks: [rank] };
const mixed: MechanicsData = {
  ...fixture,
  effects: [
    { ...primary, levels: { 8: { levelRequirement: 26, cost: { Mana: 8 } } } },
    { ...secondary, hidden: false },
  ],
  gems: [
    active,
    { ...active, gameId: "gem-B" },
    {
      ...gem,
      gameId: "support-C",
      name: "Cold Hits",
      grantedEffectId: "Bonus",
      tags: { support: true },
      additionalEffects: [],
      unresolved: [],
      ranks: [rank],
    },
  ],
};
const discover = indexMechanics(mixed);
test("discovery keeps independent slots, role boundaries, costs and effect provenance", () => {
  const bundle = buildEvidence(discover, request);
  expect(bundle.compatibility).toBe("unevaluated");
  const [branch, weapon, skill, support, passives] = bundle.sections;
  expect(branch.candidates[0].id).toBe("Monk1");
  expect(weapon.match).toBe("tag");
  expect(skill.candidates.map((c) => c.id)).toEqual(["gem-A", "gem-B"]);
  expect(skill.candidates[0].gaps).toContain("Unavailable secondary effect Unknown");
  expect(skill.candidates[0].details?.selectedRank).toMatchObject({
    rank: 1,
    effectRank: 8,
    cost: { Mana: 8 },
  });
  expect(support.candidates[0].details?.effects).toMatchObject([
    { id: "Bonus", requireSkillTypes: ["Hit", "Cold", "AND"], file: "sup_int.lua" },
  ]);
  expect(passives.candidates.map((c) => c.id)).toEqual(["two"]);
  expect(new Set(bundle.sources.map((s) => s.file)).size).toBe(bundle.sources.length);
  expect(bundle.sources.find((s) => s.file === "sup_int.lua")?.revision).toBe(lock.pobCommit);
  expect(buildEvidence(discover, { ...request, support: ["gem-A"] }).sections[3].total).toBe(0);
});
test("missing class path and rank stay explicit without filtering the weapon or choosing a fallback", () => {
  const { sections } = buildEvidence(discover, {
    ...request,
    class: "Witch",
    skill: "gem-B",
    rank: 7,
    support: ["missing", "Cold Hits"],
  });
  expect(sections.map((s) => s.total)).toEqual([0, 1, 1, 0, 1, 0]);
  expect(sections[2].match).toBe("id");
  expect(sections[2].candidates[0].details?.selectedRank).toBeNull();
  expect(sections[2].candidates[0].gaps).toContain("Rank unavailable");
  expect(sections[3].match).toBe("missing");
});
test("byte limits preserve identifiers and whole conditions, even with multibyte source text", () => {
  const large = { ...primary, description: "雪".repeat(maxEvidenceBytes) };
  const index = indexMechanics({
    ...mixed,
    effects: [large, mixed.effects[1]],
    gems: [
      ...Array.from({ length: 7 }, (_, n) => ({ ...active, gameId: "skill" + n })),
      mixed.gems[2],
    ],
  });
  const bundle = buildEvidence(index, request);
  expect(Buffer.byteLength(JSON.stringify(bundle))).toBeLessThanOrEqual(maxEvidenceBytes);
  expect(bundle.sections[2]).toMatchObject({ total: 7, remaining: 3 });
  expect(bundle.sections[2].candidates[0]).toMatchObject({ id: "skill0", omitted: true });
  expect(bundle.sections[3].candidates[0].details?.effects).toBeDefined();
  expect(buildEvidence(index, request)).toEqual(bundle);
});
test("the evidence endpoint rejects invalid or excessive selectors", async () => {
  for (const suffix of [
    "&rank=21",
    "&rank=0",
    "&rank=1.2",
    "&skill=two",
    "&class=more",
    "&support=a&support=b&support=c&support=d",
    "&focus=!!!",
    "&action=save",
  ]) {
    const res = await getPackage(
      new Request(
        "http://localhost/api/planner-evidence?class=Witch&weapon=Bow&skill=Spark" + suffix,
      ),
    );
    expect(res.status).toBe(400);
  }
});
