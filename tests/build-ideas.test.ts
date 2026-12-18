import { test, expect } from "bun:test";
import { compareIdeas, initialGoals } from "../src/lib/build-ideas";
import { parseBuild, exportBuild } from "../src/lib/build";
import { reference, points } from "../src/lib/blood-mage";
test("soft preferences, goals and hard constraints", () => {
  expect(compareIdeas(initialGoals).ideas.map((i) => i.name)).toEqual([
    "Bloodstorm",
    "Bloodblade",
    "Vampire Assassin",
  ]);
  expect(compareIdeas({ ...initialGoals, focus: "Dagger combat" }).ideas[0].name).toBe(
    "Vampire Assassin",
  );
  expect(compareIdeas({ ...initialGoals, locked: true }).ideas.map((i) => i.name)).toEqual([
    "Bloodblade",
    "Vampire Assassin",
  ]);
  expect(compareIdeas({ ...initialGoals, locked: true, preference: "Wand" }).ideas).toHaveLength(1);
  expect(compareIdeas({ ...initialGoals, budget: 3 }).ideas).toHaveLength(0);
});
test("both skills must meet the requirements and missing data stays visible", () => {
  const result = compareIdeas({ ...initialGoals, character: { level: 40, int: 100, dex: 100 } });
  expect(result.ideas.map((i) => i.name)).toEqual(["Bloodstorm"]);
  expect(result.excluded.join(" ")).toContain("41 LEVEL");
  expect(compareIdeas({ ...initialGoals, character: { dex: 40 } }).ideas).toHaveLength(1);
  expect(compareIdeas(initialGoals).ideas.every((i) => i.assumptions.includes("Verify"))).toBe(
    true,
  );
});
test("draft round trip includes connected paid paths, gem IDs and support metadata", () => {
  for (const idea of compareIdeas(initialGoals).ideas) {
    expect(points(idea.plan)).toBe(4);
    const draft = parseBuild(exportBuild(idea.build));
    expect(draft).toEqual(idea.build);
    expect(draft.ascendancy).toBe("Witch2");
    expect(draft.passives).toEqual(
      idea.plan.shared.map((hash) => reference.nodes.find((n) => n.hash === hash)!.id),
    );
    expect(draft.skills).toHaveLength(idea.links.length);
    expect(draft.inventory_slots?.[0].additional_text).toContain(idea.weapon);
    expect(draft.description).toContain(idea.boss);
    expect(draft.skills?.[0]).toMatchObject({
      id: expect.stringContaining("Metadata/Items/"),
      support_skills: [expect.stringContaining("SupportGem")],
    });
  }
});
