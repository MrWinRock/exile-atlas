import snapshot from "./ascendancy-coverage.json";
import { ascendancies } from "./planner-ascendancies";
import { skills, type Skill } from "./build-catalogue";

export const coverage = snapshot.rows.map((row) => {
  const reader = Object.values(ascendancies).find((item) => item.id === row.id);
  const reviewed =
    reader?.tree.revision === snapshot.revision
      ? reader.tree.nodes.filter(
          (node) =>
            node.ascendancy === row.id &&
            (Object.keys(skills) as Skill[]).every(
              (skill) => reader.describe(node, skill) !== "Interaction not reviewed.",
            ),
        ).length
      : 0;
  return { ...row, reviewed };
});
export const covered = coverage.filter((r) => r.count > 0 && r.reviewed === r.count).length;
