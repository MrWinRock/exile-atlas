import { buildSchema } from "./build";
import { emptyPreview, reference } from "./blood-mage";
import {
  assessSelection,
  skills,
  supports,
  weapons,
  catalogueVersion,
  type Requirements,
  type Skill,
  type Support,
  type Weapon,
} from "./build-catalogue";
import { ascendancies, type Ascendancy } from "./planner-ascendancies";
import { passiveBudget, buildPassives } from "./passive-plan";

export type Goals = {
  preference: (typeof weapons)[Weapon]["type"];
  locked: boolean;
  focus: "Crit and recovery" | "Dagger combat" | "Hybrid";
  character: Partial<Requirements>;
  budget: number;
  compareAmazon?: boolean;
  preferredSkill?: Skill;
  simple?: boolean;
};
export const initialGoals: Goals = {
  preference: "Dagger",
  locked: false,
  focus: "Crit and recovery",
  character: {},
  budget: 4,
};
type Recipe = {
  reader?: Ascendancy;
  name: string;
  focus: Goals["focus"] | "Projectile speed" | "Mobility";
  weapon: Weapon;
  targets: string[];
  links: [Skill, Support][];
  reason: string;
  packs: string;
  boss: string;
  tradeoff: string;
  gear: string;
};
const recipes: Recipe[] = [
  {
    name: "Bloodstorm",
    focus: "Crit and recovery",
    weapon: "Attuned Wand",
    targets: ["23416", "26383"],
    links: [["Spark", "Rapid Casting I"]],
    reason:
      "Spark gains both spell leech and a higher base crit chance. A wand can prioritise spell levels over weapon crit.",
    packs: "Cast into packs, then move alongside your projectiles to collect remnants.",
    boss: "Keep casting lanes short and pause between bursts if life falls.",
    tradeoff: "Faster casting increases life spending. Open arenas can reduce repeat hits.",
    gear: "Look for lightning spell levels and cast speed. Keep enough life for repeated casts.",
  },
  {
    name: "Bloodblade",
    focus: "Hybrid",
    weapon: "Crone Knife",
    targets: ["23416", "56162"],
    links: [
      ["Bonestorm", "Rapid Casting I"],
      ["Blade Vortex", "Life Leech I"],
    ],
    reason:
      "Bonestorm supplies Impales and spell leech. Blade Vortex uses dagger crit and separate physical leech.",
    packs:
      "Release Bonestorm into a pack, then approach and channel Blade Vortex to extract Impales.",
    boss: "Reapply Impales between safe melee windows. Check blade uptime without corpses.",
    tradeoff:
      "Experimental interaction. Splitting attack and spell scaling can limit damage. Grasping Wounds delays life loss.",
    gear: "Prioritise physical dagger damage, attack accuracy and life.",
  },
  {
    name: "Vampire Assassin",
    focus: "Dagger combat",
    weapon: "Crone Knife",
    targets: ["56162", "31223"],
    links: [
      ["Ethereal Knives", "Life Leech I"],
      ["Blade Vortex", "Life Leech I"],
    ],
    reason:
      "Both attacks use dagger crit. Physical hits supply leech through supports while Crimson Power rewards energy shield on body armour.",
    packs: "Throw standard Ethereal Knives to Impale, then channel Blade Vortex near enemies.",
    boss: "Keep the target Impaled. Step away during heavy hits and collect remnants when safe.",
    tradeoff:
      "No spell leech. Stealth knives do not hit. You need accuracy, two support copies and physical hit damage.",
    gear: "Prioritise physical damage, accuracy and a high energy shield chest.",
  },
];

const daggerRecipe = recipes.find((recipe) => recipe.focus === "Dagger combat")!;
const amazonRecipe: Recipe = {
  ...daggerRecipe,
  reader: "Amazon",
  name: "Precision Hunter",
  targets: ["9294", "3065"],
  reason:
    "Critical Strike converts 25% of attack hit chance above 100% into additional crit. Mystic Harvest lets elemental damage contribute to existing life leech.",
  tradeoff:
    "Unlike Blood Mage, you lose Life Remnants and delayed life loss. Without excess accuracy or elemental damage, these nodes add little.",
  boss: "Maintain Impales with standard knives and leave melee range before heavy hits. No remnants to collect.",
  gear: "Prioritise accuracy above the hit cap, a strong dagger and a life leech source. Mystic Harvest does not grant leech.",
};

const projectileRecipes: Recipe[] = [
  {
    reader: "Deadeye",
    name: "Storm Archer",
    weapon: "Crude Bow",
    targets: ["30", "39723", "61461"],
    links: [["Lightning Arrow", "Life Leech I"]],
    focus: "Projectile speed",
    reason:
      "Gathering Winds grants Tailwind on skill use. Projectile speed helps arrows reach distant packs and projectile damage scales the arrow.",
    packs: "Aim at the front enemy so lightning beams can reach nearby targets.",
    boss: "Prioritise direct arrow hits and move between shots. Extra beam targets may be absent.",
    gear: "Upgrade bow physical damage and accuracy. Keep a reliable flask.",
    tradeoff:
      "The arrow converts 80% of physical damage to lightning and the beam converts all of it. Physical leech is limited.",
  },
  {
    reader: "Pathfinder",
    name: "Running Storm",
    weapon: "Hardwood Spear",
    targets: ["61991"],
    links: [["Lightning Spear", "Life Leech I"]],
    focus: "Mobility",
    reason:
      "Relentless Pursuit counters slows. Running Assault reduces the movement penalty when using skills on the move.",
    packs:
      "Throw at a central target for secondary bolts. Frenzy Charges can split the spear if available.",
    boss: "Keep circling and land direct throws. No extra targets or charge generation assumed.",
    gear: "Upgrade spear physical damage and accuracy. Bring a life flask.",
    tradeoff:
      "Heavy stun protection needs sprinting. Secondary lightning bolts have no remaining base physical damage to leech.",
  },
  {
    reader: "Amazon",
    name: "Storm Hunter",
    weapon: "Hardwood Spear",
    targets: ["9294", "3065"],
    links: [["Lightning Spear", "Life Leech I"]],
    focus: "Crit and recovery",
    reason:
      "Critical Strike rewards excess attack hit chance. Mystic Harvest lets elemental damage contribute to existing leech.",
    packs: "Aim the main spear into a group to send bolts to nearby enemies.",
    boss: "Maintain accuracy and check leech on direct hits against a single target.",
    gear: "Prioritise weapon damage and accuracy above the hit cap. Verify leech in game.",
    tradeoff: "No charge generator is included. Do not assume split spears or sustained recovery.",
  },
];
export function projectileMode(goals: Goals) {
  if (goals.compareAmazon) return false;
  if (!goals.locked && goals.preferredSkill)
    return goals.preferredSkill === "Lightning Arrow" || goals.preferredSkill === "Lightning Spear";
  return goals.preference === "Bow" || goals.preference === "Spear";
}
export function compareIdeas(goals: Goals) {
  const excluded: string[] = [];
  const candidates = goals.compareAmazon
    ? [daggerRecipe, amazonRecipe]
    : projectileMode(goals)
      ? projectileRecipes
      : recipes;
  const ideas = candidates.flatMap((recipe) => {
    const { weapon, targets, links, name } = recipe;
    const preferred = weapons[weapon].type === goals.preference;
    const reader = recipe.reader ?? "Blood Mage";
    const { tree, id: ascendancy, preview, base } = ascendancies[reader];
    const label = base + " · " + reader;
    const plan = targets.reduce((current, id) => preview(current, id), emptyPreview);
    const cost = passiveBudget(tree, plan).ascendancy;
    const reasons = new Set<string>();
    if (goals.locked && !preferred) reasons.add("Weapon locked to " + goals.preference);
    if (!Number.isInteger(goals.budget) || goals.budget < 0)
      reasons.add("Enter a whole point budget");
    else if (cost > goals.budget) reasons.add("Needs " + cost + " ascendancy points");
    if (!targets.every((id) => plan.shared.includes(id))) reasons.add("Unverified passive path");
    const required = { level: 0, dex: 0, int: 0 };
    const missing = new Set<string>();
    const gems = links.map(([skill, support]) => {
      const gem = skills[skill];
      const mode = gem.modes[0];
      const check = assessSelection(
        { skill, rank: gem.first, mode, weapon, support },
        goals.character,
      );
      if (check.status === "unknown") reasons.add(check.reason);
      else {
        check.errors.forEach((e) => reasons.add(e));
        check.missing.forEach((key) => missing.add(key));
        if (support === "Life Leech I" && !check.physicalLeech)
          reasons.add("No physical leech in " + mode);
        for (const key of ["level", "dex", "int"] as const)
          required[key] = Math.max(required[key], check.requirements[key]);
      }
      return {
        id: gem.id,
        additional_text: mode + " · Gem level " + gem.first,
        support_skills: [supports[support].id],
      };
    });
    if (reasons.size) {
      excluded.push(name + " — " + [...reasons].join(" · "));
      return [];
    }
    const path = plan.shared
      .map((id) => tree.nodes.find((node) => node.hash === id)!.name)
      .join(" → ");
    const needs =
      "Base setup · Level " +
      required.level +
      " · " +
      required.dex +
      " Dex · " +
      required.int +
      " Int · " +
      cost +
      " ascendancy points · 0 Spirit";
    const assumptions = missing.size
      ? "Verify " + [...missing].join(", ") + " before equipping."
      : "Entered stats meet these minimums.";
    const build = buildSchema.parse({
      name,
      ascendancy,
      skills: gems,
      passives: buildPassives(tree, plan),
      inventory_slots: [{ inventory_id: "Weapon1", additional_text: weapon + " · " + recipe.gear }],
      description: [
        label,
        recipe.reason,
        recipe.packs,
        recipe.boss,
        recipe.tradeoff,
        "Allocation order · " + path,
        needs,
        assumptions,
        "Assumes support capacity and available sockets. Check life costs in game.",
        "PoE 2 " +
          catalogueVersion.patch +
          " preview · " +
          reference.revision +
          " · Rules " +
          catalogueVersion.rules,
      ].join("\n\n"),
    });
    // A named skill outranks simplicity, goal and weapon. Never bypass exclusions.
    const skillMatch =
      !!goals.preferredSkill && links.some(([skill]) => skill === goals.preferredSkill);
    const simpleMatch = !!goals.simple && links.length === 1;
    const matches = !projectileMode(goals) && goals.focus === recipe.focus;
    return [
      {
        ...recipe,
        reader,
        label,
        build,
        plan,
        path,
        needs,
        assumptions,
        preferred,
        matches,
        skillMatch,
        simpleMatch,
        score:
          Number(skillMatch) * 8 + Number(simpleMatch) * 4 + (matches ? 2 : 0) + Number(preferred),
      },
    ];
  });
  return { ideas: ideas.sort((a, b) => b.score - a.score), excluded };
}
