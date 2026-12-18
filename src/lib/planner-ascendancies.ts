import deadeye from "./deadeye-reference.json";
import pathfinder from "./pathfinder-reference.json";
import { normalizeTree, type TreeNode } from "./tree";
import { allocatePassive, refundPassive, passiveBudget, type PassivePlan } from "./passive-plan";
import { amazonTree, amazonPoints, amazonPreview, explainAmazon } from "./amazon";
import { reference, points, preview, explain, skills, type Skill } from "./blood-mage";

const rangerNotes: Record<string, string> = {
  Deadeye:
    "Choose projectile speed and Tailwind for mobile attacks. Mark and charge bonuses need their own setup.",
  Pathfinder:
    "Choose movement, flasks or poison. Verify poison application before investing in duration or stack limits.",
  "Skill Speed": "Use skills faster. Check mana cost per second.",
  "Projectile Proximity Specialisation":
    "Choose one distance profile for projectile hits. The two bonuses are alternatives.",
  "Endless Munitions":
    "Adds a projectile where supported. Extra projectiles do not guarantee extra hits against one boss.",
  "Gathering Winds": "Using skills grants Tailwind. Keep using skills during combat to refresh it.",
  "Frenzy Charge Duration":
    "Keeps existing Frenzy Charges longer. You still need to generate them.",
  Avidity: "Can grant another Frenzy Charge when you gain one. No benefit without a charge source.",
  "Thrilling Chase":
    "Can double the benefit of spending Frenzy Charges. Check that your skill consumes charges.",
  "Mark Effect": "Strengthens your Mark skills. Include a Mark to benefit.",
  "Called Shots":
    "Socket a Mark to apply it automatically to nearby unmarked enemies. Reapplication has a delay.",
  Bullseye: "Consume a Mark to apply Critical Weakness. Applying a Mark alone is insufficient.",
  "Running Assault":
    "Reduces the movement penalty while using skills. Heavy stun protection applies while sprinting.",
  "Relentless Pursuit": "Slows leave speed unchanged. Still avoid dangerous ground effects.",
  "Poison Effect": "Strengthens poisons you inflict. It does not grant poison chance.",
  "Overwhelming Toxicity":
    "Doubles the poison limit and halves duration. Reapply quickly to benefit.",
  "Brew Concoction":
    "Choose one granted concoction. Its resource cost and support interactions are unverified.",
  "Mana Flask Charges": "Gain mana flask charges faster. This does not increase recovery per use.",
  "Life Flask Charges": "Gain life flask charges faster. This does not increase recovery per use.",
  "Enduring Elixirs":
    "Life flask effects persist at full unreserved life. Additional uses do not queue.",
  "Path Seeker":
    "Choose one alternate starting area for passive allocation. The preview does not allocate those passives.",
  "Passive Points": "Grants a regular passive point. The ascendancy point cost still applies.",
  "Traveller's Wisdom":
    "Attribute passives can give damage, defences or cost efficiency instead. Recheck equipment requirements after switching.",
  Evasion: "Increases evasion rating. Actual avoidance depends on the attacker.",
  "Sustainable Practices":
    "Evasion also contributes to elemental damage reduction. This is not a flat 60% reduction.",
};
function describeRanger(node: TreeNode, skill: Skill) {
  if (node.name === "Mirage Deadeye")
    return skills[skill].attack && skill !== "Blade Vortex"
      ? "A projectile attack can trigger the mirage. Socket a projectile attack for it to use."
      : "Requires a projectile attack to trigger. This skill is not a reviewed trigger.";
  if (node.name === "Projectile Damage" || node.name === "Projectile Speed")
    return skill === "Blade Vortex"
      ? "Orbiting blades do not gain a reviewed projectile bonus."
      : node.name === "Projectile Speed"
        ? "Projectiles travel faster. Attack and cast rates stay separate."
        : "Scales projectile damage. Check secondary hits separately.";
  return Object.hasOwn(rangerNotes, node.name)
    ? rangerNotes[node.name]
    : "Interaction not reviewed.";
}
function ranger(snapshot: typeof deadeye | typeof pathfinder, id: string) {
  const tree = { ...normalizeTree(snapshot), revision: snapshot.revision };
  return {
    base: "Ranger",
    id,
    tree,
    describe: describeRanger,
    preview(plan: PassivePlan, hash: string) {
      const change = plan.shared.includes(hash) ? refundPassive : allocatePassive;
      return change(tree, snapshot.classIndex, id, plan, 0, hash).plan;
    },
    points: (plan: PassivePlan) => passiveBudget(tree, plan).ascendancy,
  };
}
export const ascendancies = {
  "Blood Mage": {
    base: "Witch",
    id: "Witch2",
    tree: reference,
    describe: explain,
    preview,
    points,
    summary:
      "Spend life alongside mana and recover through remnants or leech. Spell leech does not cover attacks.",
  },
  Amazon: {
    base: "Huntress",
    id: "Huntress1",
    tree: amazonTree,
    describe: explainAmazon,
    preview: amazonPreview,
    points: amazonPoints,
    summary:
      "Build accuracy for weapon attacks or exploit open weaknesses. Mystic Harvest needs a separate leech source.",
  },
  Deadeye: { ...ranger(deadeye, "Ranger1"), summary: rangerNotes.Deadeye },
  Pathfinder: { ...ranger(pathfinder, "Ranger3"), summary: rangerNotes.Pathfinder },
};
export type Ascendancy = keyof typeof ascendancies;
