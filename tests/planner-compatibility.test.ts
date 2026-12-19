import {
  checkReservation,
  checkLinks,
  checkAttributes,
} from "../src/server/game-data/planner-budgets";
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
    { str: "" },
    { dex: -1 },
    { int: 1.5 },
    { sockets: null },
    { spirit: "1e2" },
    { reserved: -2 },
    { level: 0 },
    { mode: " " },
    { support: ["a", "b", "c", "d"] },
  ])
    expect(
      compatibilityQuery.safeParse({ class: "Monk", weapon: "Staff", skill: "Spark", ...invalid })
        .success,
    ).toBe(false);
});
test("missing stats stay unknown and zero is an explicit value", () => {
  const results: (boolean | null)[] = [];
  checkAttributes(
    (_, ok) => results.push(ok),
    "skillAttributes",
    { str: 0, dex: 9 },
    { str: 1, dex: 9, int: 8 },
  );
  expect(results).toEqual([false, true, null]);
});
test("links need free sockets and distinct known families", () => {
  const checks: (boolean | null)[] = [];
  const record = (_: string, ok: boolean | null) => checks.push(ok);
  checkLinks(record, [{ id: "a", family: "Leech" }, { id: "b", family: "Leech" }, { id: "c" }], 2);
  expect(checks).toEqual([false, true, false, null]);
});
test("reservations distinguish invalid budgets, missing costs and zero available", () => {
  const results: (boolean | null)[] = [];
  const record = (_: string, ok: boolean | null) => results.push(ok);
  const budget = { spirit: 30, reserved: 30 };
  checkReservation(record, { ...budget, reserved: 31 }, undefined, false, false);
  checkReservation(record, budget, undefined, true, false);
  checkReservation(record, budget, 0, true, false);
  expect(checkReservation(record, budget, 30, true, false)).toBe(-30);
  expect(results).toEqual([false, null, true, false]);
});
