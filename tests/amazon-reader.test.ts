import { expect, test } from "bun:test";
import { amazonPreview, amazonPoints, amazonTree, explainAmazon } from "../src/lib/amazon";
import { emptyPreview, reference } from "../src/lib/blood-mage";
import { coverage, covered } from "../src/lib/planner-coverage";
import report from "../src/lib/ascendancy-coverage.json";
import amazon from "../src/lib/amazon-reference.json";
import blood from "../src/lib/blood-mage.json";

test("report separates reviewed, unknown and missing records on the same patch", () => {
  expect(amazon.commit).toBe(blood.commit);
  expect(report.commit).toBe(blood.commit);
  expect(amazonTree.revision).toBe(reference.revision);
  expect(coverage).toHaveLength(27);
  expect(covered).toBe(4);
  expect(coverage.find((r) => r.id === "Witch2")).toMatchObject({ reviewed: 18, count: 18 });
  expect(coverage.find((r) => r.id === "Huntress1")).toMatchObject({ reviewed: 19, count: 19 });
  expect(coverage.find((r) => r.id === "Witch3b")).toMatchObject({ reviewed: 0, count: 0 });
  expect(coverage.find((r) => r.id === "Witch1")).toMatchObject({ reviewed: 0, count: 23 });
});
test("every paid Amazon node is reachable and refunding a prerequisite removes its branch", () => {
  for (const node of amazonTree.nodes) {
    if (node.kind === "start") continue;
    const path = amazonPreview(emptyPreview, node.hash);
    expect(path.shared).toContain(node.hash);
    expect(amazonPoints(path)).toBe(path.shared.length);
    expect(amazonPreview(path, path.shared[0])).toEqual(emptyPreview);
  }
  expect(amazonPreview(emptyPreview, "41008").shared).toEqual(["46071", "9294", "528", "41008"]);
});
test("attack bonuses and granted skill wording stay scoped", () => {
  const node = amazonTree.nodes.find((n) => n.hash === "41008")!;
  expect(explainAmazon(node, "Spark")).toContain("does not apply");
  expect(explainAmazon(node, "Blade Vortex")).toContain("25 physical");
  expect(amazonTree.nodes.find((n) => n.hash === "7979")?.grantedSkill?.typeLine).toBe(
    "Elemental Surge",
  );
  expect(explainAmazon({ ...node, name: "Unknown" }, "Spark")).toBe("Interaction not reviewed.");
});
