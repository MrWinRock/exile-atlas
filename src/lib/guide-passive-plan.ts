import type { BuildGuide, GuidePassiveNode } from "./build-guide";
import { normalizePassivePlan } from "./passive-plan";
import type { Tree } from "./tree";

// Display filters must never remove prerequisites from the transferred path.
export function guidePassivePlan(
  tree: Tree,
  overview: Pick<BuildGuide["overview"], "className" | "ascendancyId">,
  nodes: GuidePassiveNode[],
  ascendancyPoints: number,
  points: number,
) {
  const owner = tree.classes.find(c =>
    c.name.toLowerCase() === overview.className.toLowerCase() &&
    c.ascendancies.some(a => a.id === overview.ascendancyId));
  if (!owner) throw new Error("Class or ascendancy missing from planner tree");
  const selected = nodes.filter(n => !n.isStart &&
    (n.ascendancy ? n.order <= ascendancyPoints : n.order <= points));
  const hashes = (set: GuidePassiveNode["weaponSet"]) =>
    selected.filter(n => n.weaponSet === set).map(n => n.hash);
  const plan = normalizePassivePlan(tree, owner.index, overview.ascendancyId, {
    shared: hashes("shared"), weapon1: hashes("set1"), weapon2: hashes("set2"),
  });
  if (!selected.length || plan.shared.length + plan.weapon1.length + plan.weapon2.length !== selected.length)
    throw new Error("Incomplete passive handoff");
  return { classIndex: owner.index, plan };
}
