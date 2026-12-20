import { describe, expect, test } from "bun:test";
import {
  analyzeResourcesAndRecovery,
  analyzeSynergiesAndConflicts,
  classifyWeaponRestriction,
  detectCombos,
  evaluateResourceCost,
  isUtilityOnlySkill,
  resolveGemAttributes,
  resolveWeaponLevel,
  scoreCandidateDimensions,
} from "@/server/game-data/planner-mechanics";
import { evaluateCompatibility } from "@/server/game-data/planner-compatibility";
import { discover, discoveryPolicy } from "@/server/game-data/planner-discovery";
import { loadKnowledge } from "@/server/game-data/planner-knowledge";
import type { EffectEvidence, MechanicsData } from "@/server/game-data/planner-search";

const stubSource = {
  file: "test.lua",
  url: "https://example.com/test.lua",
  sha256: "0".repeat(64),
  bytes: 100,
  revision: "testrev",
};

function makeEffect(overrides: Partial<EffectEvidence> = {}): EffectEvidence {
  return {
    id: "TestSkill",
    name: "Test Skill",
    source: stubSource,
    description: "",
    hidden: false,
    legacy: false,
    fromItem: false,
    fromTree: false,
    isTrigger: false,
    isLineage: false,
    castTime: 0.7,
    support: false,
    weaponTypes: null,
    skillTypes: ["Spell", "Hit", "Lightning"],
    minionSkillTypes: null,
    requireSkillTypes: null,
    excludeSkillTypes: null,
    addSkillTypes: null,
    cannotBeSupported: false,
    ignoreMinionTypes: false,
    statSets: [{ index: 1, label: "Base", stats: {}, constantStats: {} }],
    ...overrides,
  };
}

function makeWeapon(overrides: Partial<MechanicsData["weapons"][number]> = {}) {
  return {
    id: "Metadata/Items/Weapons/TwoHandWeapons/Staves/FourStaff2",
    name: "Gelid Staff",
    type: "Staff",
    file: "staff.lua",
    tags: { staff: true },
    req: {},
    ...overrides,
  } as MechanicsData["weapons"][number];
}

describe("Phase 5A deterministic mechanics rules", () => {
  test("distinguishes unrestricted spells/warcries from attacks with missing weapon restriction data", () => {
    const staff = makeWeapon();
    const spell = classifyWeaponRestriction(
      makeEffect({ skillTypes: ["Spell", "Hit", "Lightning"], weaponTypes: null }),
      staff,
    );
    expect(spell.kind).toBe("unrestricted");
    expect(spell.pass).toBe(true);

    const warcry = classifyWeaponRestriction(
      makeEffect({ skillTypes: ["Warcry", "Area", "Chaos"], weaponTypes: null }),
      staff,
    );
    expect(warcry.kind).toBe("unrestricted");
    expect(warcry.pass).toBe(true);

    // Attack with missing weaponTypes MUST remain unknown (never guessed compatible).
    const shieldAttack = classifyWeaponRestriction(
      makeEffect({ skillTypes: ["Attack", "Hit", "Melee"], weaponTypes: null }),
      staff,
    );
    expect(shieldAttack.kind).toBe("missing");
    expect(shieldAttack.pass).toBeNull();

    // Meta trigger with missing weaponTypes MUST remain unknown.
    const metaTrigger = classifyWeaponRestriction(
      makeEffect({
        skillTypes: ["Meta", "Persistent", "Buff", "TriggersOtherSkill"],
        weaponTypes: null,
      }),
      staff,
    );
    expect(metaTrigger.kind).toBe("missing");
    expect(metaTrigger.pass).toBeNull();
  });

  test("resolves starter weapon level from explicit req table while keeping missing req unknown", () => {
    expect(resolveWeaponLevel(makeWeapon({ req: {} }))).toBe(1);
    expect(resolveWeaponLevel(makeWeapon({ req: { level: 33, int: 60 } }))).toBe(33);
    expect(resolveWeaponLevel(makeWeapon({ req: undefined }))).toBeNull();
  });

  test("resolves verified standard-curve gem attributes and refuses unverified weights or disagreements", () => {
    // Verified standard pure INT gem at rank 9 (lvl 31 -> 57 Int)
    const ok = resolveGemAttributes({
      tier: 9,
      reqWeights: { str: 0, dex: 0, int: 100 },
      rank: {
        rank: 9,
        effectRank: 9,
        level: 31,
        pobAttributes: { str: 0, dex: 0, int: 57 },
        reviewedAttributes: null,
      },
    });
    expect(ok.source).toBe("standard-curve");
    expect(ok.required).toEqual({ str: 0, dex: 0, int: 57 });

    // Verified 50/50 DEX/INT split at rank 9 (lvl 31 -> 32 Dex, 32 Int)
    const split = resolveGemAttributes({
      tier: 9,
      reqWeights: { str: 0, dex: 50, int: 50 },
      rank: {
        rank: 9,
        effectRank: 9,
        level: 31,
        pobAttributes: { str: 0, dex: 32, int: 32 },
        reviewedAttributes: null,
      },
    });
    expect(split.source).toBe("standard-curve");
    expect(split.required).toEqual({ str: 0, dex: 32, int: 32 });

    // Tier-0 / zero-weight internal skill stays unverified
    const tier0 = resolveGemAttributes({
      tier: 0,
      reqWeights: { str: 0, dex: 0, int: 0 },
      rank: {
        rank: 1,
        effectRank: 1,
        level: 1,
        pobAttributes: { str: 0, dex: 0, int: 0 },
        reviewedAttributes: null,
      },
    });
    expect(tier0.source).toBe("unverified");
    expect(tier0.required).toBeNull();

    // Asymmetric weight (25/0/75) stays unverified
    const asym = resolveGemAttributes({
      tier: 5,
      reqWeights: { str: 25, dex: 0, int: 75 },
      rank: {
        rank: 5,
        effectRank: 5,
        level: 14,
        pobAttributes: { str: 10, dex: 0, int: 22 },
        reviewedAttributes: null,
      },
    });
    expect(asym.source).toBe("unverified");
    expect(asym.required).toBeNull();

    // Disagreement with PoB >= 8 stays unverified
    const disagree = resolveGemAttributes({
      tier: 9,
      reqWeights: { str: 0, dex: 0, int: 100 },
      rank: {
        rank: 9,
        effectRank: 9,
        level: 31,
        pobAttributes: { str: 0, dex: 0, int: 99 },
        reviewedAttributes: null,
      },
    });
    expect(disagree.source).toBe("unverified");
    expect(disagree.required).toBeNull();
  });

  test("excludes utility-only skills from primary slot unless explicitly requested", () => {
    const leapSlam = makeEffect({ skillTypes: ["Attack", "Hit", "Melee", "Slam", "Travel", "Jumping"] });
    expect(isUtilityOnlySkill(leapSlam, 7, false)).toBe(true);
    expect(isUtilityOnlySkill(leapSlam, 7, true)).toBe(false);

    const waveOfFrost = makeEffect({ skillTypes: ["Attack", "Hit", "Melee", "Cold", "Movement", "Jumping"] });
    expect(isUtilityOnlySkill(waveOfFrost, 7, false)).toBe(true);

    const orbOfStorms = makeEffect({ skillTypes: ["Spell", "Hit", "Lightning", "Orb", "Limit"] });
    expect(isUtilityOnlySkill(orbOfStorms, 5, false)).toBe(true);

    const spark = makeEffect({ skillTypes: ["Spell", "Projectile", "Hit", "Lightning"] });
    expect(isUtilityOnlySkill(spark, 1, false)).toBe(false);
  });

  test("detects ascendancy synergies, wasted modifiers, and support conflicts", () => {
    const sunderNode = {
      hash: "26383",
      id: "AscendancyWitch2Notable2_",
      name: "Sunder the Flesh",
      stats: ["Base Critical Hit Chance for Spells is 15%"],
      out: [],
      isNotable: true,
      ascendancyId: "Witch2",
    } as unknown as MechanicsData["nodes"][number];

    // Sunder the Flesh is wasted on Bonestorm (already 15% base crit)
    const bonestormFindings = analyzeSynergiesAndConflicts({
      mainName: "Bonestorm",
      mainId: "Metadata/Items/Gem/SkillGemBonestorm",
      mainEffect: makeEffect({ skillTypes: ["Spell", "Hit", "Physical"] }),
      mainTypes: new Set(["Spell", "Hit", "Physical"]),
      supports: [{ id: "sup1", name: "Brutality I" }],
      connectedNodes: [sunderNode],
      ascendancyNodes: [sunderNode],
    });
    expect(bonestormFindings.some((f) => f.kind === "wasted" && /Bonestorm/.test(f.summary))).toBe(true);

    // Sunder the Flesh is synergy for Spark (9% -> 15% base crit)
    const sparkFindings = analyzeSynergiesAndConflicts({
      mainName: "Spark",
      mainId: "Metadata/Items/Gems/SkillGemSpark",
      mainEffect: makeEffect({ skillTypes: ["Spell", "Hit", "Lightning", "Projectile"] }),
      mainTypes: new Set(["Spell", "Hit", "Lightning", "Projectile"]),
      supports: [
        { id: "sup1", name: "Ballistics" },
        { id: "sup2", name: "Fire Attunement" },
      ],
      connectedNodes: [sunderNode],
      ascendancyNodes: [sunderNode],
    });
    expect(sparkFindings.some((f) => f.kind === "synergy" && /15%/.test(f.summary))).toBe(true);
    expect(sparkFindings.some((f) => f.kind === "synergy" && /Ballistics/.test(f.summary))).toBe(true);
    expect(sparkFindings.some((f) => f.kind === "conflict" && /Fire Attunement/.test(f.summary))).toBe(true);
  });

  test("distinguishes pack on-kill recovery from lone-boss recovery", () => {
    const onKillOnly = analyzeResourcesAndRecovery({
      mainName: "Viper Strike",
      mainTypes: new Set(["Attack", "Hit", "Chaos"]),
      connectedNodes: [
        {
          hash: "63431",
          id: "LeechingToxins",
          name: "Leeching Toxins",
          stats: ["Recover 3% of maximum Life on Killing a Poisoned Enemy"],
          out: [],
        } as unknown as MechanicsData["nodes"][number],
      ],
      supports: [],
      resourceCost: evaluateResourceCost({ supportRanks: [], hasSanguimancy: false }),
    });
    expect(onKillOnly.hasPackRecovery).toBe(true);
    expect(onKillOnly.hasBossRecovery).toBe(false);
    expect(onKillOnly.warnings.some((w) => /lone boss/i.test(w))).toBe(true);
  });

  test("detects setup/payoff loops and scores 8 dimensions within 0-100 bounds", () => {
    const combos = detectCombos({
      mainName: "Viper's Bite",
      mainEffect: makeEffect({
        skillTypes: ["Attack", "Hit", "Melee", "Chaos"],
        description: "Transforms regular Poison into Necrotic Poison.",
      }),
      companionName: "Viper Strike",
      companionEffect: makeEffect({
        skillTypes: ["Attack", "Hit", "Melee", "Chaos"],
        description: "Perform a noxious stab that Poisons enemies.",
      }),
      connectedNodes: [],
    });
    expect(combos.some((c) => c.kind === "setup-payoff" && /Necrotic Poison/.test(c.summary))).toBe(true);

    const scores = scoreCandidateDimensions({
      mainTypes: new Set(["Spell", "Projectile", "Hit", "Lightning"]),
      companionTypes: new Set(["Spell", "Orb", "Lightning"]),
      hasCompanion: true,
      synergies: [{ kind: "synergy", source: "Sunder the Flesh", summary: "15% crit" }],
      combos,
      recovery: { pack: ["remnants"], boss: ["spell leech"], warnings: [], hasBossRecovery: true, hasPackRecovery: true },
      unknownCount: 0,
      totalChecks: 10,
      gemTier: 1,
      weaponLevel: 1,
      supportAttrTotal: 10,
      passivePoints: 10,
      ascendancyPoints: 4,
      spiritRemaining: 80,
      weaponMatchesSkill: true,
      goalMatchCount: 3,
      preferredSkill: true,
      preferredWeapon: true,
      prefs: { priority: "bossing" },
    });
    for (const value of Object.values(scores)) {
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThanOrEqual(100);
    }
  });
});

describe("Phase 5A snapshot regression tests", () => {
  test("improves release validation scenarios and prevents known bad recommendations", async () => {
    const search = await loadKnowledge();
    const offline = {
      ...discoveryPolicy(new Request("http://127.0.0.1/test")),
      reserve: async () => "disabled" as const,
    };
    const defaults = {
      level: 65,
      str: 100,
      dex: 100,
      int: 100,
      sockets: 2,
      points: 10,
      ascendancyPoints: 4,
      spirit: 100,
      reserved: 20,
      utilitySockets: 1,
    };

    // 1. Titan slam must NOT recommend Leap Slam (movement skill) as main
    const titan = await discover(
      search,
      { ...defaults, class: "Warrior", ascendancy: "Titan", goal: "slam", lockWeapon: "One Hand Mace" },
      offline,
    );
    expect(titan.candidates.length).toBe(3);
    expect(titan.candidates.every((c) => c.skill !== "Leap Slam")).toBe(true);
    expect(titan.candidates.every((c) => c.eligible)).toBe(true);

    // 2. Invoker cold melee must NOT recommend Wave of Frost as main or Fire Attunement as support
    const invoker = await discover(
      search,
      { ...defaults, class: "Monk", ascendancy: "Invoker", goal: "cold melee", lockWeapon: "Quarterstaff" },
      offline,
    );
    expect(invoker.candidates.every((c) => c.skill !== "Wave of Frost")).toBe(true);
    expect(invoker.candidates.every((c) => !c.supports.includes("Fire Attunement"))).toBe(true);
    expect(invoker.candidates.every((c) => c.eligible)).toBe(true);

    // 3. Amazon Spear lightning projectiles must recommend Spear attacks, not Spark/Arc
    const amazon = await discover(
      search,
      { ...defaults, class: "Huntress", ascendancy: "Amazon", goal: "lightning projectiles", lockWeapon: "Spear" },
      offline,
    );
    expect(amazon.candidates[0].skill).toBe("Lightning Spear");
    expect(amazon.candidates.every((c) => c.skill !== "Spark" && c.skill !== "Arc")).toBe(true);

    // 4. Blood Mage Spark T15 Lv 88 Gelid Staff resolves with Sunder the Flesh + Vitality Siphon
    const spark = await discover(
      search,
      {
        ...defaults,
        class: "Witch",
        ascendancy: "Blood Mage",
        goal: "Spark lightning critical hits for T15 maps and bosses",
        lockWeapon: "Gelid Staff",
        lockSkill: "Spark",
        rank: 19,
        level: 88,
        int: 158,
        str: 86,
        dex: 42,
      },
      offline,
    );
    expect(spark.candidates.length).toBe(1);
    expect(spark.candidates[0].eligible).toBe(true);
    expect(spark.candidates[0].gaps).toEqual([]);
    expect(spark.candidates[0].passiveTargets.some((n) => n.name === "Sunder the Flesh")).toBe(true);

    // 5. Blood Mage soft dagger preference allows stronger alternative while retaining dagger options
    const soft = await discover(
      search,
      { ...defaults, class: "Witch", ascendancy: "Blood Mage", goal: "physical attack life leech", weapon: "Dagger" },
      offline,
    );
    expect(soft.candidates.some((c) => c.request.weapon.includes("Dagger"))).toBe(true);
    expect(soft.candidates.some((c) => !c.request.weapon.includes("Dagger"))).toBe(true);

    // 6. Shadow Assassin Poison Daggers discovers Viper's Bite + Viper Strike / Cobra Lash
    const assassin = await discover(
      search,
      {
        ...defaults,
        class: "Shadow",
        ascendancy: "Assassin",
        goal: "poison dual dagger ambush with necrotic poison",
        lockWeapon: "Dagger",
      },
      offline,
    );
    expect(assassin.candidates.length).toBe(3);
    expect(assassin.candidates.some((c) => c.skill === "Viper's Bite" || c.skill === "Cobra Lash")).toBe(true);
    expect(assassin.candidates.every((c) => c.eligible)).toBe(true);

    // 7. Genuinely unknown attack restrictions stay unknown in compatibility checker
    const shieldCheck = evaluateCompatibility(search, {
      class: "Warrior",
      ascendancy: "Titan",
      weapon: "Wooden Club",
      skill: "Shield Charge",
      mode: "Charge",
      level: 50,
      str: 100,
    });
    expect(shieldCheck.checks.some((c) => c.rule === "weaponType" && c.status === "unknown")).toBe(true);
  });
});
