import { expect, test } from "bun:test";
import { ascendancies } from "../src/lib/planner-ascendancies";
import { coverage } from "../src/lib/planner-coverage";
import { emptyPreview } from "../src/lib/blood-mage";
import { assessSelection, skills } from "../src/lib/build-catalogue";
import { scopeIntent, localIntent, applyIntent } from "../src/lib/build-intent";
import { compareIdeas, initialGoals } from "../src/lib/build-ideas";
import { parseBuild, exportBuild } from "../src/lib/build";

test("both Ranger trees have connected paths and explicit choices", () => {
  for (const reader of [ascendancies.Deadeye, ascendancies.Pathfinder]) {
    const count = reader.tree.nodes.length;
    expect(coverage.find((r) => r.id === reader.id)).toMatchObject({ count, reviewed: count });
    expect(reader.tree.nodes.some((n) => n.stats.some((s) => s.startsWith("Choice 2")))).toBe(true);
    for (const node of reader.tree.nodes) {
      if (node.kind === "start") continue;
      const plan = reader.preview(emptyPreview, node.hash);
      expect(plan.shared).toContain(node.hash);
      expect(reader.preview(plan, plan.shared[0])).toEqual(emptyPreview);
    }
  }
});
test("weapon requirements, converted secondary hits and physical leech", () => {
  for (const [skill, weapon, wrong] of [
    ["Lightning Arrow", "Crude Bow", "Hardwood Spear"],
    ["Lightning Spear", "Hardwood Spear", "Crude Bow"],
  ] as const) {
    const gem = skills[skill];
    const choice = {
      skill,
      weapon,
      rank: gem.first,
      mode: gem.modes[0],
      support: "Life Leech I",
    } as const;
    expect(assessSelection(choice, { level: 6, dex: 14 })).toMatchObject({
      status: "eligible",
      crit: 5,
      physicalLeech: true,
      impale: undefined,
    });
    expect(assessSelection({ ...choice, weapon: wrong })).toMatchObject({
      status: "incompatible",
      crit: null,
      physicalLeech: false,
    });
    expect(assessSelection({ ...choice, mode: gem.modes[1] })).toMatchObject({
      physicalLeech: false,
    });
    expect(assessSelection({ ...choice, support: "Rapid Casting I" }).status).toBe("incompatible");
  }
});
test("named skill overrides soft bow preference while locks, levels and points still filter", () => {
  const goals = applyIntent(initialGoals, localIntent("Try Lightning Spear with a bow"));
  expect(goals.preference).toBe("Bow");
  expect(compareIdeas(goals).ideas[0].weapon).toBe("Hardwood Spear");
  expect(compareIdeas({ ...goals, locked: true }).ideas.map((i) => i.weapon)).toEqual([
    "Crude Bow",
  ]);
  expect(compareIdeas({ ...goals, character: { dex: 13 } }).ideas.map((i) => i.weapon)).toEqual([
    "Crude Bow",
  ]);
  expect(compareIdeas({ ...goals, budget: 3 }).ideas).toHaveLength(0);
  expect(localIntent("avoid Lightning Spear").preference).toBeNull();
});
test("projectile drafts round trip with paid nodes, correct class and skill IDs", () => {
  const { ideas } = compareIdeas({ ...initialGoals, preference: "Bow" });
  expect(ideas.map((i) => i.build.ascendancy)).toEqual(["Ranger1", "Ranger3", "Huntress1"]);
  for (const idea of ideas) {
    const reader = ascendancies[idea.reader];
    expect(reader.points(idea.plan)).toBe(4);
    const draft = parseBuild(exportBuild(idea.build));
    expect(draft).toEqual(idea.build);
    expect(draft.passives).toEqual(
      idea.plan.shared.map((h) => reader.tree.nodes.find((n) => n.hash === h)!.id),
    );
    expect(draft.skills?.[0]).toMatchObject({ id: skills[idea.links[0][0]].id });
  }
});
test("projectile requests cannot leak an inferred goal into other comparisons", () => {
  const intent = localIntent("ranged bow attacks with Lightning Arrow");
  expect(intent.focus).toBeNull();
  expect(scopeIntent({ ...intent, focus: "Hybrid" })).toEqual(intent);
  expect(applyIntent(initialGoals, intent).focus).toBe(initialGoals.focus);
});
