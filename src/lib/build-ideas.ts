import { buildSchema } from "./build";
import { emptyPreview, points, preview, reference } from "./blood-mage";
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
import { buildPassives } from "./passive-plan";

export type Goals = {
  preference: "Dagger" | "Wand";
  locked: boolean;
  focus: "Crit and recovery" | "Dagger combat" | "Hybrid";
  character: Partial<Requirements>;
  budget: number;
};
export const initialGoals: Goals = {
  preference: "Dagger",
  locked: false,
  focus: "Crit and recovery",
  character: {},
  budget: 4,
};
type Recipe = {
  name: string;
  focus: Goals["focus"];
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

export function compareIdeas(goals: Goals) {
  const excluded: string[] = [];
  const ideas = recipes.flatMap((recipe) => {
    const { weapon, targets, links, name } = recipe;
    const preferred = weapons[weapon].type === goals.preference;
    const plan = targets.reduce((current, id) => preview(current, id), emptyPreview);
    const reasons = new Set<string>();
    if (goals.locked && !preferred) reasons.add("Weapon locked to " + goals.preference);
    if (!Number.isInteger(goals.budget) || goals.budget < 0)
      reasons.add("Enter a whole point budget");
    else if (points(plan) > goals.budget)
      reasons.add("Needs " + points(plan) + " ascendancy points");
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
      .map((id) => reference.nodes.find((node) => node.hash === id)!.name)
      .join(" → ");
    const needs =
      "Level " +
      required.level +
      " · " +
      required.dex +
      " Dex · " +
      required.int +
      " Int · " +
      points(plan) +
      " ascendancy points";
    const assumptions = missing.size
      ? "Verify " + [...missing].join(", ") + " before equipping."
      : "Entered stats meet these minimums.";
    const build = buildSchema.parse({
      name,
      ascendancy: "Witch2",
      skills: gems,
      passives: buildPassives(reference, plan),
      inventory_slots: [{ inventory_id: "Weapon1", additional_text: weapon + " · " + recipe.gear }],
      description: [
        recipe.reason,
        recipe.packs,
        recipe.boss,
        recipe.tradeoff,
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
    // Focus outranks a soft weapon preference. Preserve reviewed order for ties.
    const matches = goals.focus === recipe.focus;
    return [
      {
        ...recipe,
        build,
        plan,
        path,
        needs,
        assumptions,
        preferred,
        matches,
        score: (matches ? 2 : 0) + Number(preferred),
      },
    ];
  });
  return { ideas: ideas.sort((a, b) => b.score - a.score), excluded };
}
