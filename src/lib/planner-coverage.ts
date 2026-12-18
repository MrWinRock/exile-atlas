import snapshot from "./ascendancy-coverage.json";
import { reference, explain } from "./blood-mage";
import { amazonTree, explainAmazon } from "./amazon";
import { skills, type Skill } from "./build-catalogue";

export const coverage = snapshot.rows.map((row) => {
  const reader =
    row.id === "Huntress1"
      ? { tree: amazonTree, describe: explainAmazon }
      : row.id === "Witch2"
        ? { tree: reference, describe: explain }
        : undefined;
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
export const covered = coverage.filter((r) => r.reviewed > 0).length;
