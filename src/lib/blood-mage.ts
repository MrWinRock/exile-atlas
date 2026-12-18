import snapshot from "./blood-mage.json";
import { normalizeTree, type TreeNode } from "./tree";
import { allocatePassive, passiveBudget, refundPassive, type PassivePlan } from "./passive-plan";

// GGG 1.0.0 preview. The API reports a Git tree SHA, distinct from the commit SHA.
export const reference = { ...normalizeTree(snapshot), revision: snapshot.revision };
export const source =
  "https://github.com/grindinggear/poe2-skilltree-export/tree/" + snapshot.commit;
export const emptyPreview: PassivePlan = { shared: [], weapon1: [], weapon2: [] };
export function preview(plan: PassivePlan, hash: string) {
  const change = plan.shared.includes(hash) ? refundPassive : allocatePassive;
  return change(reference, 1, "Witch2", plan, 0, hash).plan;
}
export const points = (plan: PassivePlan) => passiveBudget(reference, plan).ascendancy;
export function revisionStatus(revision?: string) {
  if (!revision) return "Live revision unverified";
  return revision === reference.revision
    ? "Matches loaded tree"
    : "Tree changed · historical preview only";
}
export function readable(value: string) {
  return value
    .replace(/\[([^\]]+)\]/g, (_, s: string) => s.split("|").pop() ?? "")
    .replace(/<underline>\{([^}]+)\}/g, "$1");
}
export const skills = {
  "Blade Vortex": { attack: true, physical: true },
  "Ethereal Knives": { attack: true, physical: true },
  Bonestorm: { attack: false, physical: true },
  Spark: { attack: false, physical: false },
};
export type Skill = keyof typeof skills;
export function explain(node: TreeNode, skill: Skill): string {
  const { attack, physical } = skills[skill];
  switch (node.name) {
    case "Blood Mage":
      return "Start here. Sanguimancy connects all branches and costs no points.";
    case "Sanguimancy":
      return "Budget life alongside mana. Collect remnants after hits or kills to recover life.";
    case "Life Leech":
      return "Increases existing leech. You still need a source of leech.";
    case "Vitality Siphon":
      return attack
        ? "No spell leech for this dagger attack. Look for physical attack leech instead."
        : "Spell hits can now leech life. Check recovery against a single target.";
    case "Sanguine Tides":
      return "Leech can persist at full life. Recover life through leech to charge Blood Reservoir.";
    case "Sunder the Flesh":
      return attack
        ? "Weapon crit is unchanged. This only affects spells."
        : skill === "Spark"
          ? "Raises Spark’s base crit from 9% to 15%."
          : "Bonestorm already has 15% base crit. This adds no base chance.";
    case "Spell Critical Chance":
      return attack
        ? "Does not increase dagger attack crit."
        : "Increases spell crit relative to its base chance.";
    case "Physical Damage":
      return physical
        ? "Scales the physical portion of this skill."
        : "Spark deals lightning damage by default. No direct benefit.";
    case "Blood Barbs":
      return "Adds a separate physical spell. Plan for its life cost and distinguish hits from Corrupted Blood.";
    case "Grasping Wounds":
      return "Recover during the delay. You still lose the deferred life.";
    case "Crimson Power":
      return "Choose a body armour with energy shield to gain maximum life.";
    case "Life":
      return "Increases your life pool, giving more room for skill costs and hits.";
    case "Curse Effect":
      return "Requires a curse in your setup to provide a benefit.";
    case "Whispers of the Flesh":
      return "Keep enemies cursed to limit their regeneration and available life.";
    case "Minion Damage":
      return "Only helps minions. Your own hits gain no damage.";
    case "Dominion of Blood":
      return "Dominate needs cursed enemies to die. Expect fewer allies against a lone boss.";
    default:
      return "Interaction not reviewed.";
  }
}
