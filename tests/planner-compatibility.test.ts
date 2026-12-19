import { expect, test } from "bun:test";
import {
  matchesTypes,
  supportTypes,
  compatibilityQuery,
} from "../src/server/game-data/planner-compatibility";

test("support expressions preserve postfix order and implicit alternatives", () => {
  const expression = ["Attack", "Hit", "AND", "Spell", "NOT", "AND", "Minion"];
  expect(matchesTypes(expression, ["Attack", "Hit"])).toBe(true);
  expect(matchesTypes(expression, ["Attack", "Hit", "Spell"])).toBe(false);
  expect(matchesTypes(expression, ["Minion"])).toBe(true);
  expect(matchesTypes(["Attack", "Spell", "OR"], ["Spell"])).toBe(true);
  expect(matchesTypes(["Attack", "AND"], ["Attack"])).toBeNull();
  expect(matchesTypes(["NOT"], [])).toBeNull();
});
test("minions can meet requirements but exclusions apply to the base skill", () => {
  const rule = {
    ignoreMinionTypes: false,
    requireSkillTypes: ["Attack"],
    excludeSkillTypes: ["Instant"],
  };
  expect(supportTypes(rule, ["Spell"], ["Attack", "Instant"])).toBe(true);
  expect(supportTypes({ ...rule, ignoreMinionTypes: true }, ["Spell"], ["Attack"])).toBe(false);
  expect(supportTypes(rule, ["Instant"], ["Attack"])).toBe(false);
  expect(supportTypes({ ...rule, requireSkillTypes: [] }, ["Spell"])).toBe(true);
  expect(supportTypes({ ...rule, excludeSkillTypes: null }, ["Attack"])).toBeNull();
});
test("reject invalid character levels, empty mode and excessive support requests", () => {
  for (const invalid of [
    { level: 101 },
    { level: 0 },
    { mode: " " },
    { support: ["a", "b", "c", "d"] },
  ])
    expect(
      compatibilityQuery.safeParse({ class: "Monk", weapon: "Staff", skill: "Spark", ...invalid })
        .success,
    ).toBe(false);
});
