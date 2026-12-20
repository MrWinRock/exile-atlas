import { z } from "zod";
import { buildSchema } from "./build";

export const PROGRESSION_STAGE_DEFS = [
  { id: "act-1", label: "Act 1", levelRange: "1–15", minLevel: 1, maxLevel: 15, regularPoints: 12, ascendancyPoints: 0, spiritBudget: 30 },
  { id: "act-2", label: "Act 2", levelRange: "16–30", minLevel: 16, maxLevel: 30, regularPoints: 28, ascendancyPoints: 2, spiritBudget: 30 },
  { id: "act-3", label: "Act 3", levelRange: "31–43", minLevel: 31, maxLevel: 43, regularPoints: 44, ascendancyPoints: 4, spiritBudget: 60 },
  { id: "act-4", label: "Act 4", levelRange: "44–51", minLevel: 44, maxLevel: 51, regularPoints: 56, ascendancyPoints: 4, spiritBudget: 60 },
  { id: "act-5", label: "Act 5", levelRange: "52–59", minLevel: 52, maxLevel: 59, regularPoints: 66, ascendancyPoints: 4, spiritBudget: 100 },
  { id: "act-6", label: "Act 6", levelRange: "60–65", minLevel: 60, maxLevel: 65, regularPoints: 76, ascendancyPoints: 4, spiritBudget: 100 },
  { id: "early-maps", label: "Early maps", levelRange: "66–80", minLevel: 66, maxLevel: 80, regularPoints: 92, ascendancyPoints: 6, spiritBudget: 100 },
  { id: "endgame-t15", label: "Endgame & T15", levelRange: "81–90", minLevel: 81, maxLevel: 90, regularPoints: 108, ascendancyPoints: 8, spiritBudget: 100 },
  { id: "pinnacle-boss", label: "Pinnacle prep", levelRange: "88+", minLevel: 88, maxLevel: 100, regularPoints: 116, ascendancyPoints: 8, spiritBudget: 100 },
] as const;

export type StageId = (typeof PROGRESSION_STAGE_DEFS)[number]["id"];

export const CAMPAIGN_REWARDS: Record<StageId, string[]> = {
  "act-1": [
    "Clearfell (Beira of the Rotten Pack): +10% Cold Resistance (permanent).",
    "Hunting Grounds (The Crowbell): +2 Passive Skill Points.",
    "Freythorn (The King in the Mists): +30 Maximum Spirit (permanent).",
  ],
  "act-2": [
    "Traitor's Passage (Balbala): Djinn Barya to unlock Trial of the Sekhemas (first 2 Ascendancy points).",
    "Keth (Kabala, Constrictor Queen): +2 Passive Skill Points.",
    "Spires of Deshar (Sisters of Garukhan): +10% Lightning Resistance (permanent).",
  ],
  "act-3": [
    "Azak Bog (Ignagduk, the Bog Witch): +30 Maximum Spirit (total 60 Spirit).",
    "Jungle Ruins (Mighty Silverfist): +2 Passive Skill Points.",
    "Jiquani's Machinarium (Blackjaw, the Remnant): +10% Fire Resistance (permanent).",
    "Chimeral Wetlands (Trial of Chaos): Chimeral Inscribed Ultimatum for Ascendancy points 3–4.",
  ],
  "act-4": [
    "Halls of the Dead (Yama the White & trials): Permanent elemental resistance and passive point rewards.",
    "Check Act 4 side bosses for bonus passive skill points before moving to Act 5.",
  ],
  "act-5": [
    "Blighted Crypt (Source of the Blight): +40 Maximum Spirit (total 100 campaign Spirit).",
    "Theater of Flesh and Grand Arena (Thrax): Permanent Passive Skill Point rewards.",
  ],
  "act-6": [
    "Oriana's Dream (Church of the Fractured): Permanent Passive Skill Point reward.",
    "Re-check elemental resistance caps (75% Fire/Cold/Lightning) after final campaign penalties before entering maps.",
  ],
  "early-maps": [
    "Complete a 3-floor Trial of the Sekhemas or 10-trial Ultimatum for Ascendancy points 5–6.",
    "Unlock Atlas passive points through Tier 1–10 waystone completion.",
  ],
  "endgame-t15": [
    "Complete a 4-floor Trial of the Sekhemas or Defeat the Trialmaster (3 Fates) for Ascendancy points 7–8.",
    "Verify corrupted/high-tier gems, resistance caps, and lone-boss sustain on plain T15 waystones before adding dangerous mods.",
  ],
  "pinnacle-boss": [
    "Test single-target burst, flask recovery, and defensive uptime against lone map bosses without kill-reliant buffs.",
    "Confirm weapon-set passive allocations and boss support swaps before spending pinnacle keys.",
  ],
};

export const guideSupportSchema = z.object({
  id: z.string(),
  name: z.string(),
  priority: z.number().int().min(1),
  tier: z.number().int().nonnegative().optional(),
  attribute: z.enum(["str", "dex", "int"]).optional(),
  description: z.string().optional(),
});

export const guideSkillGroupSchema = z.object({
  id: z.string(),
  name: z.string(),
  role: z.enum(["main", "setup", "utility", "spirit"]),
  gemLevel: z.number().int().min(1),
  requiredLevel: z.number().int().min(1),
  tier: z.number().int().nonnegative(),
  mode: z.string(),
  spiritCost: z.number().int().nonnegative().default(0),
  supports: z.array(guideSupportSchema),
  acquisitionNote: z.string(),
  verified: z.boolean(),
});

export const guideEquipmentSlotSchema = z.object({
  slot: z.string(),
  recommendedBases: z.array(z.string()),
  priorityMods: z.array(z.string()),
  note: z.string(),
});

export const guideStageSchema = z.object({
  id: z.string(),
  label: z.string(),
  levelRange: z.string(),
  minLevel: z.number().int(),
  maxLevel: z.number().int(),
  headline: z.string(),
  summary: z.string(),
  passiveBudget: z.number().int().nonnegative(),
  ascendancyBudget: z.number().int().nonnegative(),
  spiritBudget: z.number().int().nonnegative(),
  mainSkills: z.array(guideSkillGroupSchema),
  utilitySkills: z.array(guideSkillGroupSchema),
  equipment: z.array(guideEquipmentSlotSchema),
  attributes: z.object({
    str: z.number().int().nonnegative(),
    dex: z.number().int().nonnegative(),
    int: z.number().int().nonnegative(),
    verified: z.boolean(),
  }),
  spiritPlan: z.object({
    available: z.number().int().nonnegative(),
    reserved: z.number().int().nonnegative(),
    remaining: z.number().int(),
    allocations: z.array(
      z.object({
        skill: z.string(),
        spirit: z.number().int().nonnegative(),
        note: z.string(),
      }),
    ),
  }),
  passiveStep: z.object({
    targetRegularPoints: z.number().int().nonnegative(),
    targetAscendancyPoints: z.number().int().nonnegative(),
    focusSummary: z.string(),
    ascendancyOrder: z.array(z.string()),
  }),
  campaignRewards: z.array(z.string()),
  rotations: z.object({
    mapping: z.array(z.string()),
    bossing: z.array(z.string()),
  }),
  troubleshooting: z.array(
    z.object({
      symptom: z.string(),
      fix: z.string(),
    }),
  ),
  checklist: z.array(
    z.object({
      id: z.string(),
      text: z.string(),
    }),
  ),
});

export const guidePassiveNodeSchema = z.object({
  hash: z.string(),
  id: z.string(),
  name: z.string(),
  x: z.number(),
  y: z.number(),
  stats: z.array(z.string()),
  isNotable: z.boolean(),
  isFree: z.boolean(),
  isKeystone: z.boolean(),
  isStart: z.boolean().default(false),
  ascendancy: z.boolean(),
  stageIndex: z.number().int().min(0),
  order: z.number().int().min(0),
  weaponSet: z.enum(["shared", "set1", "set2"]).default("shared"),
  edges: z.array(z.string()),
});

export const guideEvidenceItemSchema = z.object({
  kind: z.enum(["skill", "support", "weapon", "passive"]),
  id: z.string(),
  name: z.string(),
  file: z.string(),
  revision: z.string(),
  referenceUrl: z.string().optional(),
});

export const buildGuideSchema = z.object({
  schemaVersion: z.literal(1),
  id: z.string(),
  generatedAt: z.string(),
  patch: z.string(),
  snapshotSha256: z.string(),
  overview: z.object({
    title: z.string(),
    subtitle: z.string(),
    className: z.string(),
    ascendancyName: z.string(),
    ascendancyId: z.string(),
    weaponFamily: z.string(),
    weaponBase: z.string(),
    weaponId: z.string().optional(),
    characterLevel: z.number().int().optional(),
    mainSkill: z.string(),
    mainSkillId: z.string(),
    goal: z.string(),
    playstyleSummary: z.string(),
    budgetTier: z.string(),
    priority: z.string(),
    defenseFocus: z.string(),
    complexity: z.string(),
    confidence: z.enum(["high", "medium", "low"]),
    eligible: z.boolean(),
    strengths: z.array(z.string()),
    weaknesses: z.array(z.string()),
    synergies: z.array(z.string()),
    conflicts: z.array(z.string()),
    combos: z.array(z.string()),
    recovery: z.object({
      pack: z.array(z.string()),
      boss: z.array(z.string()),
      warnings: z.array(z.string()),
    }),
    scores: z.object({
      mapping: z.number(),
      bossing: z.number(),
      survivability: z.number(),
      sustainability: z.number(),
      equipmentDependency: z.number(),
      complexity: z.number(),
      progression: z.number(),
      confidence: z.number(),
      overall: z.number(),
    }),
    lockedPreferences: z.object({
      weapon: z.string().optional(),
      skill: z.string().optional(),
    }),
    uncertainties: z.array(z.string()),
  }),
  stages: z.array(guideStageSchema).min(1),
  passiveTree: z.object({
    classStartHash: z.string(),
    ascendancyStartHash: z.string().optional(),
    hasOfficialCoordinates: z.boolean(),
    totalRegularPoints: z.number().int().nonnegative(),
    totalAscendancyPoints: z.number().int().nonnegative(),
    maxRegularBudget: z.number().int().nonnegative(),
    maxAscendancyBudget: z.number().int().nonnegative(),
    connectivityValid: z.boolean(),
    budgetValid: z.boolean(),
    ascendancyOrder: z.array(
      z.object({
        order: z.number().int().min(1),
        hash: z.string(),
        id: z.string(),
        name: z.string(),
        stageId: z.string(),
        stats: z.array(z.string()),
        free: z.boolean(),
      }),
    ),
    nodes: z.array(guidePassiveNodeSchema),
    weaponSetNotes: z.object({
      set1: z.string(),
      set2: z.string(),
    }),
  }),
  evidence: z.array(guideEvidenceItemSchema),
  draft: buildSchema,
});

export type BuildGuide = z.infer<typeof buildGuideSchema>;
export type GuideStage = z.infer<typeof guideStageSchema>;
export type GuidePassiveNode = z.infer<typeof guidePassiveNodeSchema>;
