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
