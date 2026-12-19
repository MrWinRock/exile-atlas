import { routePlanner } from "../src/server/game-data/planner-routes";
import { test, expect } from "bun:test";
import { proposals, discoveryQuery } from "../src/server/game-data/planner-discovery";
test("discovery output contains only bounded evidence references", () => {
  const pick = { option: 0, link: 1 };
  expect(proposals.safeParse({ picks: [pick] }).success).toBe(true);
  for (const picks of [
    [],
    [pick, pick, pick, pick],
    [{ ...pick, option: 8 }],
    [{ ...pick, link: -1 }],
    [{ ...pick, link: 3 }],
    [{ ...pick, status: "compatible" }],
    [{ ...pick, option: 0.5 }],
  ]) {
    expect(proposals.safeParse({ picks }).success).toBe(false);
  }
});
test("preferences and explicit locks remain independent from the goal", () => {
  const request = {
    class: "Witch",
    ascendancy: "Blood Mage",
    goal: "Use a wand",
    weapon: "Dagger",
  };
  expect(discoveryQuery.parse(request).lockWeapon).toBeUndefined();
  expect(discoveryQuery.parse({ ...request, lockWeapon: "Dagger" }).lockWeapon).toBe("Dagger");
  for (const bad of [
    { goal: " " },
    { goal: "a".repeat(401) },
    { ascendancy: "" },
    { model: "other" },
    { support: ["guess"] },
  ])
    expect(discoveryQuery.safeParse({ ...request, ...bad }).success).toBe(false);
});
test("route suggestions preserve allocations, traverse reverse edges and respect free connectors", () => {
  const tree = {
    classes: [{ name: "Witch" }],
    ascendancies: [{ id: "w", name: "Blood Mage", classIndex: 0, directNodes: 3, base: "Witch" }],
    nodes: [
      { hash: "1", classStartIndex: 0, out: ["2"] },
      { hash: "2", id: "a", name: "Path" },
      { hash: "3", id: "b", name: "Cold damage", isNotable: true, out: ["2"] },
      { hash: "4", ascendancyId: "w", isAscendancyStart: true, out: ["5"] },
      { hash: "5", id: "c", name: "Free", ascendancyId: "w", isFree: true, out: ["6"] },
      { hash: "6", id: "d", name: "Cold spell", ascendancyId: "w", isNotable: true },
    ],
  };
  const input = {
    class: "Witch",
    ascendancy: "Blood Mage",
    passive: ["2"],
    points: 2,
    ascendancyPoints: 1,
  };
  expect(routePlanner(tree, input)(["cold"], ["Spell"]).passive).toEqual(["2", "3", "5", "6"]);
  expect(routePlanner(tree, input)(["cold"], ["Attack"]).passive).toEqual(["2", "3"]);
  expect(
    routePlanner(tree, { ...input, points: 1, ascendancyPoints: 0 })(["cold"], ["Spell"]).passive,
  ).toEqual(["2"]);
  expect(input.passive).toEqual(["2"]);
});
test("utility socket budget is separate from the main skill", () => {
  const req = { class: "Monk", ascendancy: "Invoker", goal: "cold", sockets: 2 };
  expect(discoveryQuery.parse(req).utilitySockets).toBe(0);
  for (const n of [-1, 1.5, 4])
    expect(discoveryQuery.safeParse({ ...req, utilitySockets: n }).success).toBe(false);
});
