import { test, expect } from "bun:test";
import { fitScore, goalMatches } from "../src/server/game-data/planner-ranking";

const base = {
  preferredSkill: false,
  preferredWeapon: false,
  matches: 1,
  recovery: false,
  unknowns: 0,
  points: 10,
  supportCost: 15,
};
test("weapon preference wins ties but yields to stronger evidence", () => {
  const preferred = fitScore({ ...base, preferredWeapon: true });
  expect(preferred).toBeGreaterThan(fitScore(base));
  expect(preferred).toBeLessThan(fitScore({ ...base, matches: 2 }));
  expect(preferred).toBeLessThan(fitScore({ ...base, recovery: true }));
  expect(preferred).toBeLessThan(fitScore({ ...base, preferredSkill: true }));
});
test("lower point and attribute demands and fewer gaps improve rank", () => {
  for (const change of [{ unknowns: 1 }, { points: 20 }, { supportCost: 30 }])
    expect(fitScore({ ...base, ...change })).toBeLessThan(fitScore(base));
});
test("match distinct goal terms and normalize common plural forms", () => {
  expect(
    goalMatches(
      "Build with physical attacks and Chaos damage for bosses",
      "physical Attack Chaos boss",
    ),
  ).toEqual(["physical", "attack", "chaos", "boss"]);
  expect(goalMatches("Life life leech", "lifetap life")).toEqual(["life"]);
});
