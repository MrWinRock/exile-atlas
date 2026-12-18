// PoE 2 1.0.0. Reviewed subset only. Sources and update procedure in docs/ai-build-planner.md.
export const catalogueVersion = {
  patch: "1.0.0",
  pob: "3d6df1a6600976d50131baa5698e606f31e51db5",
  rules: 2,
} as const;

export const weapons = {
  "Crude Bow": {
    id: "Metadata/Items/Weapons/TwoHandWeapons/Bows/FourBow1",
    type: "Bow",
    crit: 5,
    level: 1,
    dex: 0,
    int: 0,
  },
  "Hardwood Spear": {
    id: "Metadata/Items/Weapons/OneHandWeapons/OneHandSpears/FourSpear1",
    type: "Spear",
    crit: 5,
    level: 1,
    dex: 0,
    int: 0,
  },
  "Crone Knife": {
    id: "Metadata/Items/Weapons/OneHandWeapons/Daggers/FourDagger2",
    type: "Dagger",
    crit: 17,
    level: 5,
    dex: 9,
    int: 8,
  },
  "Glass Shank": {
    id: "Metadata/Items/Weapons/OneHandWeapons/Daggers/FourDagger1",
    type: "Dagger",
    crit: 15,
    level: 1,
    dex: 0,
    int: 0,
  },
  "Attuned Wand": {
    id: "Metadata/Items/Weapons/OneHandWeapons/Wands/FourWand3",
    type: "Wand",
    crit: null,
    level: 1,
    dex: 0,
    int: 0,
  },
} as const;
export const supports = {
  "Life Leech I": { id: "Metadata/Items/Gems/SupportGemLifeThief", source: "Life_Leech_I" },
  "Rapid Casting I": { id: "Metadata/Items/Gems/SupportGemArcaneTempo", source: "Rapid_Casting_I" },
} as const;
export const skills = {
  "Lightning Arrow": {
    id: "Metadata/Items/Gems/SkillGemLightningArrow",
    attack: true,
    requires: "Bow",
    physical: true,
    first: 1,
    crit: null,
    modes: ["Arrow", "Beam"],
  },
  "Lightning Spear": {
    id: "Metadata/Items/Gems/SkillGemLightningSpear",
    attack: true,
    requires: "Spear",
    physical: true,
    first: 3,
    crit: null,
    modes: ["Spear", "Lightning bolt"],
  },
  "Blade Vortex": {
    id: "Metadata/Items/Gems/SkillGemBladeVortex",
    attack: true,
    requires: "Dagger",
    physical: true,
    first: 11,
    crit: null,
    modes: ["Extraction", "Orbiting blades"],
  },
  "Ethereal Knives": {
    id: "Metadata/Items/Gems/SkillGemEtherealKnives",
    attack: true,
    requires: "Dagger",
    physical: true,
    first: 1,
    crit: null,
    modes: ["Standard", "Stealth"],
  },
  Bonestorm: {
    id: "Metadata/Items/Gem/SkillGemBonestorm",
    attack: false,
    physical: true,
    first: 5,
    crit: 15,
    modes: ["Self-cast"],
  },
  Spark: {
    id: "Metadata/Items/Gems/SkillGemSpark",
    attack: false,
    physical: false,
    first: 1,
    crit: 9,
    modes: ["Self-cast"],
  },
} as const;
export type Skill = keyof typeof skills;
export type Weapon = keyof typeof weapons;
export type Support = keyof typeof supports;
export type Requirements = { level: number; dex: number; int: number };
// PoE2DB Level Effect tables for these six gems only. Index 0 is gem level 1.
// A zero source level means no restriction beyond starting at character level 1.
const levels = [1, 3, 6, 10, 14, 18, 22, 26, 31, 36, 41, 46, 52, 58, 64, 66, 72, 78, 84, 90];
const pureAttribute = [
  4, 9, 14, 21, 28, 35, 41, 48, 57, 65, 74, 82, 92, 103, 113, 116, 126, 137, 147, 157,
];
const split = [4, 7, 9, 13, 17, 20, 24, 28, 32, 37, 41, 46, 51, 57, 62, 64, 70, 75, 80, 86];

export function gemRequirements(skill: Skill, rank: number): Requirements | undefined {
  if (
    !Object.hasOwn(skills, skill) ||
    !Number.isInteger(rank) ||
    rank < skills[skill].first ||
    rank > levels.length
  )
    return;
  const i = rank - 1;
  const data = skills[skill];
  if (data.attack && data.requires !== "Dagger")
    return { level: levels[i], dex: pureAttribute[i], int: 0 };
  return {
    level: levels[i],
    dex: skills[skill].attack ? split[i] : 0,
    int: skills[skill].attack ? split[i] : pureAttribute[i],
  };
}
export type Selection = {
  skill: Skill;
  rank: number;
  mode: string;
  weapon: Weapon;
  support?: Support;
};
export function assessSelection(choice: Selection, character: Partial<Requirements> = {}) {
  const { skill, rank, mode, weapon, support } = choice;
  const gem = gemRequirements(skill, rank);
  if (
    !gem ||
    !Object.hasOwn(weapons, weapon) ||
    !skills[skill].modes.some((m) => m === mode) ||
    (support !== undefined && !Object.hasOwn(supports, support))
  )
    return { status: "unknown", reason: "Unreviewed gem level, mode, weapon or support." } as const;
  const base = weapons[weapon],
    data = skills[skill];
  const requirements = {
    level: Math.max(base.level, gem.level),
    dex: Math.max(base.dex, gem.dex),
    int: Math.max(base.int, gem.int),
  };
  const errors: string[] = [];
  const missing: string[] = [];
  const compatible = data.attack && base.type === data.requires;
  if (data.attack && !compatible)
    errors.push("This attack requires a " + data.requires.toLowerCase() + ".");
  const lightningOnly = mode === "Beam" || mode === "Lightning bolt";
  const stealth = skill === "Ethereal Knives" && mode === "Stealth";
  if (support === "Life Leech I" && !data.attack)
    errors.push("Life Leech I requires attack hits. Spell hits can use Vitality Siphon instead.");
  if (support === "Rapid Casting I" && data.attack)
    errors.push("Rapid Casting I requires a spell with a cast time.");
  for (const key of ["level", "dex", "int"] as const) {
    const value = character[key];
    if (!requirements[key]) continue;
    if (value === undefined) missing.push(key);
    else if (!Number.isInteger(value) || value < 0 || (key === "level" && value > 100))
      errors.push("Invalid " + key + " value.");
    else if (value < requirements[key])
      errors.push(
        "Requires " +
          requirements[key] +
          " " +
          key.toUpperCase() +
          " (short by " +
          (requirements[key] - value) +
          ").",
      );
  }
  const physicalLeech = support === "Life Leech I" && compatible && !stealth && !lightningOnly;
  const effect = stealth
    ? "Spectral Impales do not hit. This mode cannot leech life on hit."
    : lightningOnly
      ? "This hit converts all base physical damage to lightning. Do not count on physical leech."
      : physicalLeech
        ? "Eligible physical attack damage can leech life. Check physical damage after conversion."
        : support === "Rapid Casting I" && !data.attack
          ? "Faster casting can increase resource spending per second."
          : undefined;
  return {
    status: errors.length ? "incompatible" : missing.length ? "incomplete" : "eligible",
    requirements,
    errors,
    missing,
    effect,
    physicalLeech,
    crit: data.attack ? (compatible && !stealth ? base.crit : null) : data.crit,
    impale: stealth
      ? "Spectral Impale"
      : skill === "Blade Vortex"
        ? mode === "Extraction"
          ? "Extracts Impales"
          : "Orbiting hits"
        : skill === "Bonestorm" || skill === "Ethereal Knives"
          ? "Applies Impale"
          : undefined,
  } as const;
}
