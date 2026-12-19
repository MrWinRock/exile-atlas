import {
  checkCapacity,
  checkLock,
  reservationCount,
} from "../src/server/game-data/planner-build-checks";
import { checkPaths } from "../src/server/game-data/planner-paths";
import {
  linkedSpirit,
  checkLifeBalance,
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
test("flat Spirit extras precede percentage modifiers and rounding", () => {
  expect(
    linkedSpirit({ spiritReservationFlat: 30 }, [
      { spiritReservationFlat: 10 },
      { reservationMultiplier: 20 },
    ]),
  ).toBe(48);
  expect(linkedSpirit({ spiritReservationFlat: 30 }, [{ reservationMultiplier: 25 }])).toBe(38);
  expect(
    linkedSpirit({ spiritReservationFlat: 100 }, [
      { reservationMultiplier: -10 },
      { reservationMultiplier: 20 },
    ]),
  ).toBe(108);
});
test("life balance requires comparable measured rates", () => {
  const results: (boolean | null)[] = [];
  const record = (_: string, ok: boolean | null) => results.push(ok);
  expect(checkLifeBalance(record, 30, 30)).toBe(0);
  expect(checkLifeBalance(record, 30, 0)).toBe(-30);
  checkLifeBalance(record, 30);
  expect(results).toEqual([true, false, null]);
});
test("reject malformed passive hashes, point budgets and rates", () => {
  for (const invalid of [
    { passive: ["abc"] },
    { points: -1 },
    { ascendancyPoints: 1.5 },
    { lifeRecoveryPerSecond: -1 },
    { leech: "yes" },
  ])
    expect(
      compatibilityQuery.safeParse({
        class: "Witch",
        weapon: "Crone Knife",
        skill: "Blade Vortex",
        ...invalid,
      }).success,
    ).toBe(false);
});
test("only allocated connectors count for reachability and free nodes cost zero", () => {
  const tree = {
    classes: [{ name: "Witch" }],
    ascendancies: [],
    nodes: [
      { hash: "1", classStartIndex: [0, 1], out: ["2"] },
      { hash: "2", id: "connector", isFree: true },
      { hash: "3", id: "paid", out: ["2"] },
    ],
  };
  const input = { class: "Witch", passive: ["2", "3"], points: 1 };
  const checks: (boolean | null)[] = [];
  const record = (_: string, ok: boolean | null) => checks.push(ok);
  const result = checkPaths(tree, input, record);
  expect(result?.points).toBe(1);
  expect(result?.reachable).toEqual(["2", "3"]);
  expect(checks).toEqual([true, true]);
  expect(checkPaths(tree, { ...input, passive: ["3"] }, record)?.reachable).toEqual([]);
  expect(checks.at(-1)).toBe(false);
});
test("locks only constrain explicit selections and unresolved candidates stay unknown", () => {
  const outcomes: (boolean | null)[] = [];
  const record = (_: string, ok: boolean | null) => outcomes.push(ok);
  checkLock(record, "weapon", undefined, ["Wand"]);
  checkLock(record, "weapon", "dagger", ["Crone Knife", "Dagger"]);
  checkLock(record, "weapon", "Wand", ["Crone Knife", "Dagger"]);
  checkLock(record, "weapon", "Wand", []);
  expect(outcomes).toEqual([true, false, null]);
});
test("support capacity pools all groups by attribute", () => {
  const link = (attribute: string) => ({ id: attribute, facts: { attribute, effects: [] } });
  const outcomes: (boolean | null)[] = [];
  const totals = checkCapacity(
    (_, ok) => outcomes.push(ok),
    [link("str"), link("dex"), link("int"), link("dex")],
    { str: 5, dex: 9 },
  );
  expect(totals).toEqual({ str: 5, dex: 10, int: 5 });
  expect(outcomes).toEqual([true, false, null]);
});
test("free minions cannot exceed the active count", () => {
  const outcomes: (boolean | null)[] = [];
  const record = (_: string, ok: boolean | null) => outcomes.push(ok);
  const types = ["MultipleReservation", "Minion"];
  expect(reservationCount(record, types, 3, 3)).toBe(0);
  expect(reservationCount(record, types, 2, 3)).toBeUndefined();
  expect(reservationCount(record, types)).toBeUndefined();
  expect(outcomes).toEqual([true, false, null]);
});
test("invalid instance counts and empty selectors are rejected", () => {
  for (const invalid of [
    { instances: 0 },
    { freeInstances: -1 },
    { instances: 1.5 },
    { lockWeapon: " " },
    { triggerTarget: "" },
    { effect: "" },
    { otherSupport: [""] },
  ])
    expect(
      compatibilityQuery.safeParse({
        class: "Witch",
        weapon: "Crone Knife",
        skill: "Blade Vortex",
        ...invalid,
      }).success,
    ).toBe(false);
});
