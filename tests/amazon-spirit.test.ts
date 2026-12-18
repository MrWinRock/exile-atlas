import { test, expect } from "bun:test";
import { compareIdeas, initialGoals } from "../src/lib/build-ideas";
import { checkSpirit, triggerDraft, castOnCritical } from "../src/lib/spirit-check";
import { parseBuild, exportBuild } from "../src/lib/build";
import amazon from "../src/lib/amazon-reference.json";
import blood from "../src/lib/blood-mage.json";
const character = { level: 58, int: 103, dex: 41 };
const goals = { ...initialGoals, compareAmazon: true, character };
const enough = { total: 130, reserved: 30 };
test("same dagger and gems, distinct four-point ascendancy paths", () => {
  expect(amazon.commit).toBe(blood.commit);
  const { ideas } = compareIdeas(goals);
  expect(ideas).toHaveLength(2);
  const [witch, huntress] = ideas;
  expect(witch.weapon).toBe(huntress.weapon);
  expect(witch.build.skills).toEqual(huntress.build.skills);
  expect(witch.build.ascendancy).toBe("Witch2");
  expect(huntress.build.ascendancy).toBe("Huntress1");
  expect(huntress.build.passives).toEqual([
    "AscendancyHuntress1Small1",
    "AscendancyHuntress1Notable1",
    "AscendancyHuntress1Small9",
    "AscendancyHuntress1Notable9",
  ]);
  expect(huntress.path).toBe("Accuracy → Critical Strike → Life Leech → Mystic Harvest");
  for (const overrides of [
    { budget: 3 },
    { locked: true, preference: "Wand" as const },
    { character: { level: 40 } },
    { character: { dex: 40 } },
  ])
    expect(compareIdeas({ ...goals, ...overrides }).ideas).toHaveLength(0);
});
test("unknown, negative, overcommitted and fractional Spirit never unlock variants", () => {
  for (const input of [{ total: 100 }, { reserved: 0 }, {}])
    expect(checkSpirit(input, character).status).toBe("unknown");
  for (const input of [
    { total: 100, reserved: -1 },
    { total: 101.5, reserved: 1 },
    { total: 0, reserved: 1 },
    { total: NaN, reserved: 0 },
    { total: 99, reserved: 0 },
  ]) {
    expect(checkSpirit(input, character).status).toBe("blocked");
  }
  expect(checkSpirit(enough, {}).status).toBe("unknown");
  for (const invalid of [{ level: 57 }, { level: 101 }, { int: 102 }])
    expect(checkSpirit(enough, { ...character, ...invalid }).status).toBe("blocked");
  expect(checkSpirit({ total: 129, reserved: 30 }, character).errors.join()).toContain(
    "Short by 1 Spirit",
  );
  expect(checkSpirit(enough, character)).toMatchObject({ status: "ready", remaining: 0 });
  expect(checkSpirit({ total: 150, reserved: 30 }, character).remaining).toBe(20);
});
test("trigger saves a separate guide and leaves all three base recipes available", () => {
  expect(compareIdeas(initialGoals).ideas).toHaveLength(3);
  const base = compareIdeas(goals).ideas[1].build;
  expect(triggerDraft(base, { total: 99, reserved: 0 }, character)).toBeUndefined();
  const draft = parseBuild(exportBuild(triggerDraft(base, enough, character)!));
  expect(draft.ascendancy).toBe("Huntress1");
  expect(draft.passives).toEqual(base.passives);
  expect(draft.skills?.[2]).toMatchObject({ id: castOnCritical.id });
  expect(draft.skills?.[3]).toMatchObject({ id: "Metadata/Items/Gems/SkillGemSpark" });
  expect(draft.description).toContain("Socket Spark manually");
  expect(base.skills).toHaveLength(2);
});
