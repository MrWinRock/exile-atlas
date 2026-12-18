import { expect, test } from "bun:test";
import {
  assessSelection,
  gemRequirements,
  skills,
  weapons,
  supports,
  type Selection,
  type Skill,
} from "../src/lib/build-catalogue";
const dagger: Selection = {
  skill: "Blade Vortex",
  rank: 11,
  mode: "Extraction",
  weapon: "Crone Knife",
  support: "Life Leech I",
};
const stats = { level: 41, dex: 41, int: 41 };
test("all reviewed ranks have monotonic requirements with distinct first and last levels", () => {
  for (const name of Object.keys(skills) as Skill[]) {
    const data = skills[name];
    const dexOnly = name === "Lightning Arrow" || name === "Lightning Spear";
    expect(gemRequirements(name, data.first - 1)).toBeUndefined();
    expect(gemRequirements(name, 21)).toBeUndefined();
    expect(gemRequirements(name, 11.5)).toBeUndefined();
    for (let i = data.first; i <= 20; i++) {
      const req = gemRequirements(name, i)!;
      expect(req.level).toBeGreaterThan(gemRequirements(name, i - 1)?.level ?? 0);
      if (dexOnly) {
        expect(req.int).toBe(0);
        expect(req.dex).toBeGreaterThan(gemRequirements(name, i - 1)?.dex ?? 0);
        continue;
      }
      expect(req.int).toBeGreaterThan(gemRequirements(name, i - 1)?.int ?? 0);
      expect(req.dex).toBe(data.attack ? req.int : 0);
    }
    expect(gemRequirements(name, 20)).toEqual({
      level: 90,
      dex: dexOnly ? 157 : data.attack ? 86 : 0,
      int: dexOnly ? 0 : data.attack ? 86 : 157,
    });
  }
  expect(gemRequirements("Bonestorm", 5)).toEqual({ level: 14, dex: 0, int: 28 });
  expect(gemRequirements("Spark", 11)?.int).toBe(74);
});
test("check both weapon and gem, without guessing character values", () => {
  expect(assessSelection(dagger)).toMatchObject({ status: "incomplete", requirements: stats });
  expect(assessSelection(dagger, stats)).toMatchObject({ status: "eligible", crit: 17 });
  for (const invalid of [{ level: 40 }, { dex: 40 }, { int: 40 }, { level: 101 }, { int: NaN }]) {
    expect(assessSelection(dagger, { ...stats, ...invalid }).status).toBe("incompatible");
  }
  expect(assessSelection({ ...dagger, weapon: "Attuned Wand" })).toMatchObject({
    status: "incompatible",
    crit: null,
  });
  expect(
    assessSelection({ ...dagger, skill: "Spark", mode: "Self-cast", rank: 1, support: undefined }),
  ).toMatchObject({ requirements: { level: 5, dex: 9, int: 8 }, crit: 9 });
});
test("attack support and spell support respect hit mode and eligibility", () => {
  const knives: Selection = { ...dagger, skill: "Ethereal Knives", mode: "Standard" };
  expect(assessSelection(knives, stats).effect).toContain("can leech");
  expect(assessSelection(knives, stats).physicalLeech).toBe(true);
  expect(assessSelection({ ...knives, mode: "Stealth" }, stats).physicalLeech).toBe(false);
  expect(assessSelection({ ...knives, mode: "Stealth" }, stats).effect).toContain("cannot leech");
  expect(assessSelection({ ...dagger, support: "Rapid Casting I" }, stats).status).toBe(
    "incompatible",
  );
  const spell: Selection = { ...dagger, skill: "Bonestorm", rank: 5, mode: "Self-cast" };
  expect(assessSelection(spell, stats).status).toBe("incompatible");
  expect(assessSelection({ ...spell, support: "Rapid Casting I" }, stats)).toMatchObject({
    status: "eligible",
    crit: 15,
  });
});
test("unknown modes and unreviewed data never pass", () => {
  for (const input of [
    { mode: "Stealth" },
    { rank: 10 },
    { weapon: "Bow" },
    { skill: "Fireball" },
    { support: "Unverified" },
  ]) {
    expect(assessSelection({ ...dagger, ...input } as Selection, stats).status).toBe("unknown");
  }
  const ids = [...Object.values(weapons), ...Object.values(skills), ...Object.values(supports)].map(
    (item) => item.id,
  );
  expect(new Set(ids).size).toBe(13);
});
