import snapshot from "./amazon-reference.json";
import { normalizeTree, type TreeNode } from "./tree";
import { skills, type Skill } from "./build-catalogue";
import { allocatePassive, refundPassive, passiveBudget, type PassivePlan } from "./passive-plan";

export const amazonTree = { ...normalizeTree(snapshot), revision: snapshot.revision };
export function amazonPreview(plan: PassivePlan, hash: string) {
  const change = plan.shared.includes(hash) ? refundPassive : allocatePassive;
  return change(amazonTree, snapshot.classIndex, "Huntress1", plan, 0, hash).plan;
}
export const amazonPoints = (plan: PassivePlan) => passiveBudget(amazonTree, plan).ascendancy;

export function explainAmazon(node: TreeNode, skill: Skill): string {
  const { attack, physical } = skills[skill];
  switch (node.name) {
    case "Amazon":
      return "Start here. Choose accuracy for weapon attacks or review the defensive and recovery paths.";
    case "Accuracy":
      return attack
        ? "Raises accuracy for attack hits. Critical Strike can reward excess hit chance."
        : "This spell does not roll attack accuracy.";
    case "Critical Strike":
      return attack
        ? "Attack hit chance can exceed 100%. At 120% hit chance, the 20% excess gives 5 additional percentage points of critical hit chance."
        : "This spell cannot supply excess attack hit chance.";
    case "Penetrate":
      return attack
        ? "A weapon with 100 accuracy adds 25 physical damage to its attacks. Accuracy elsewhere does not count."
        : "The added weapon attack damage does not apply to this spell.";
    case "Life Leech":
      return "Increases the amount you already leech. Find a compatible leech source first.";
    case "Mystic Harvest":
      return "Elemental damage can also contribute to life leech. You still need a leech source that works with your skill.";
    case "Stalking Panther":
      return "Double evasion from helmet, gloves and boots but halve it from body armour. Compare the four pieces before allocating.";
    case "Evasion":
      return "Increases evasion rating. The chance to evade still depends on the attacker.";
    case "Azmeri Brew":
      return "Life flasks also restore mana and mana flasks also restore life. Plan your charges around both resources.";
    case "Flask Recovery":
      return "Increases the life and mana you recover from flasks.";
    case "Skill Speed":
      return "Speeds up skill use. Check whether your resources can keep up.";
    case "Predatory Instinct":
      return "Reveal weaknesses on rare and unique enemies. The damage bonus requires an open weakness.";
    case "In for the Kill":
      return "Stay near an enemy with an open weakness to gain movement and skill speed. Both bonuses are conditional.";
    case "Elemental Damage":
      if (skill === "Lightning Arrow" || skill === "Lightning Spear")
        return "Scales the lightning damage converted from physical damage on primary and secondary hits.";
      return physical
        ? "Only the elemental portion benefits. Check added damage or conversion first."
        : "Increases Spark’s lightning damage.";
    case "Elemental Surge":
      return "Spend charges to gain surges. Consumption requires a non-melee projectile attack with the weapon. Spells cannot consume them.";
    case "Surging Avatar":
      return "Also lists fire, cold and lightning surges on charge consumption. How this stacks with Elemental Surge is unverified.";
    default:
      return "Interaction not reviewed.";
  }
}
