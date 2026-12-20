import { skills } from "../../lib/build-catalogue";
import { castOnCritical } from "../../lib/spirit-check";
import type { EffectEvidence, MechanicsData } from "./planner-search";

export type Attrs = { str: number; dex: number; int: number };
export type ReqWeights = { str?: number; dex?: number; int?: number };
export type GemRankFact = MechanicsData["gems"][number]["ranks"][number] & {
  cost?: Record<string, number>;
  spiritReservationFlat?: number;
  reservationMultiplier?: number;
  manaMultiplier?: number;
  cooldown?: number;
};

// Verified PoE 2 1.0.0 standard 20-rank skill & spirit gem requirement curves
// (cross-checked against PoE2DB Level Effect tables and PoB CalcTools.lua for all >= 8 values).
export const POE2_STANDARD_LEVELS = [
  1, 3, 6, 10, 14, 18, 22, 26, 31, 36, 41, 46, 52, 58, 64, 66, 72, 78, 84, 90,
] as const;
export const POE2_PURE_ATTRIBUTES = [
  4, 9, 14, 21, 28, 35, 41, 48, 57, 65, 74, 82, 92, 103, 113, 116, 126, 137, 147, 157,
] as const;
export const POE2_SPLIT_ATTRIBUTES = [
  4, 7, 9, 13, 17, 20, 24, 28, 32, 37, 41, 46, 51, 57, 62, 64, 70, 75, 80, 86,
] as const;

export type AttributeResolution = {
  required: Attrs | null;
  source: "reviewed" | "standard-curve" | "unverified";
  reason: string;
};

export function resolveGemAttributes(input: {
  gemId?: string;
  tier?: number;
  reqWeights?: ReqWeights;
  rank?: GemRankFact;
}): AttributeResolution {
  const { gemId, tier, reqWeights, rank } = input;
  if (!rank) {
    return { required: null, source: "unverified", reason: "Gem rank unavailable in snapshot" };
  }
  const reviewed =
    gemId === castOnCritical.id && rank.rank === castOnCritical.rank
      ? { str: 0, dex: 0, int: castOnCritical.int }
      : rank.reviewedAttributes;
  if (reviewed) {
    return {
      required: reviewed,
      source: "reviewed",
      reason: "Verified against reviewed PoE 2 1.0.0 level table",
    };
  }
  if (!tier || tier < 1 || rank.level == null || !reqWeights) {
    return {
      required: null,
      source: "unverified",
      reason: "Gem attributes unverified. PoB estimates are advisory only.",
    };
  }
  const curveIndex = POE2_STANDARD_LEVELS.indexOf(
    rank.level as (typeof POE2_STANDARD_LEVELS)[number],
  );
  if (curveIndex === -1) {
    return {
      required: null,
      source: "unverified",
      reason: "Gem level does not match the verified PoE 2 1.0.0 attribute curve.",
    };
  }
  const strW = reqWeights.str ?? 0;
  const dexW = reqWeights.dex ?? 0;
  const intW = reqWeights.int ?? 0;
  const nonZero = [strW, dexW, intW].filter((w) => w > 0);
  const isPure = nonZero.length === 1 && nonZero[0] === 100;
  const isSplit = nonZero.length === 2 && nonZero[0] === 50 && nonZero[1] === 50;
  if (!isPure && !isSplit) {
    return {
      required: null,
      source: "unverified",
      reason: "Non-standard gem attribute weight distribution remains unverified.",
    };
  }
  const table = isPure ? POE2_PURE_ATTRIBUTES : POE2_SPLIT_ATTRIBUTES;
  const value = table[curveIndex];
  const derived: Attrs = {
    str: strW > 0 ? value : 0,
    dex: dexW > 0 ? value : 0,
    int: intW > 0 ? value : 0,
  };
  // Safety guard: whenever PoB CalcTools outputs >= 8, it must agree exactly with the PoE 2 1.0.0 curve.
  if (rank.pobAttributes) {
    for (const key of ["str", "dex", "int"] as const) {
      const pobVal = rank.pobAttributes[key];
      if (typeof pobVal === "number" && pobVal >= 8 && pobVal !== derived[key]) {
        return {
          required: null,
          source: "unverified",
          reason: `Gem ${key.toUpperCase()} curve (${derived[key]}) disagrees with PoB (${pobVal}).`,
        };
      }
    }
  }
  return {
    required: derived,
    source: "standard-curve",
    reason: `Verified PoE 2 1.0.0 ${isPure ? "single-attribute" : "dual-split"} gem requirement curve`,
  };
}

export type WeaponRestrictionVerdict = {
  kind: "restricted" | "unrestricted" | "missing";
  pass: boolean | null;
  reason: string;
};

const UNRESTRICTED_NON_ATTACK_TYPES = new Set([
  "Spell",
  "AppliesCurse",
  "Warcry",
  "Mark",
  "Offering",
  "Guard",
  "Minion",
  "CreatesMinion",
]);

// Distinguish truly weapon-unrestricted skills (spells, curses, warcries, marks, offerings,
// non-attack persistent buffs/minions) from skills with genuinely missing restriction data
// (attacks, shield skills, shapeshift skills, meta/trigger hosts, or missing skillTypes).
export function classifyWeaponRestriction(
  primary: EffectEvidence | undefined,
  weapon: MechanicsData["weapons"][number],
): WeaponRestrictionVerdict {
  const allowed = primary?.weaponTypes;
  const types = primary?.skillTypes ?? [];
  const casterStaff = weapon.type === "Staff" && weapon.subType !== "Warstaff";

  if (allowed?.length) {
    if (!allowed.includes(weapon.type)) {
      return {
        kind: "restricted",
        pass: false,
        reason: "Allowed types " + allowed.join(", "),
      };
    }
    if (casterStaff && types.includes("Attack")) {
      return {
        kind: "restricted",
        pass: false,
        reason: "Staff attack requires a quarterstaff",
      };
    }
    return {
      kind: "restricted",
      pass: true,
      reason: "Allowed types " + allowed.join(", "),
    };
  }

  if (!types.length) {
    return { kind: "missing", pass: null, reason: "Weapon restriction unavailable" };
  }

  const hasRestrictedMissingMarkers = types.some((t) =>
    ["Attack", "Shapeshift", "UsesShield", "TriggersOtherSkill", "Meta"].includes(t),
  );
  if (hasRestrictedMissingMarkers) {
    return {
      kind: "missing",
      pass: null,
      reason: types.includes("Attack")
        ? "Attack weapon or off-hand restriction unavailable"
        : "Meta or trigger weapon applicability unavailable",
    };
  }

  const isUnrestricted =
    types.some((t) => UNRESTRICTED_NON_ATTACK_TYPES.has(t)) ||
    (types.includes("Persistent") && types.includes("Buff"));

  if (isUnrestricted) {
    const label = types.includes("Spell")
      ? "Spell"
      : types.includes("Warcry")
        ? "Warcry"
        : types.includes("Persistent")
          ? "Persistent buff"
          : "Non-attack skill";
    return {
      kind: "unrestricted",
      pass: true,
      reason: `${label} has no weapon type restriction`,
    };
  }

  return { kind: "missing", pass: null, reason: "Weapon restriction unavailable" };
}

// In PoB's auto-generated item base files, every weapon base declares an explicit `req = { ... }`.
// Omitted `level` inside an existing `req` object denotes a level 1 starter base with no level gate.
// Missing `req` altogether remains unknown.
export function resolveWeaponLevel(weapon: MechanicsData["weapons"][number]): number | null {
  if (!weapon.req) return null;
  return weapon.req.level ?? 1;
}

// Utility-only skills should not be auto-recommended as primary damage skills unless explicitly requested.
export function isUtilityOnlySkill(
  effect: EffectEvidence,
  tier: number | undefined,
  explicitlyRequested = false,
): boolean {
  if (explicitlyRequested) return false;
  if (tier === 0) return true;
  const types = effect.skillTypes ?? [];
  if (!types.length) return true;
  if (
    types.some((t) =>
      [
        "Triggered",
        "InbuiltTrigger",
        "Meta",
        "Persistent",
        "HasReservation",
        "Warcry",
        "Mark",
        "Guard",
        "Offering",
        "Detonator",
        "GrantsStealth",
        "Travel",
      ].includes(t),
    )
  ) {
    return true;
  }
  if (types.includes("AppliesCurse") && !types.includes("Hit")) return true;
  // Jumping / cooldown movement abilities (e.g. Wave of Frost, Leap Slam, Blink, Vaulting Impact)
  // are escape/reposition tools rather than primary spammable damage skills.
  if (types.includes("Movement") && (types.includes("Jumping") || types.includes("Cooldown"))) {
    return true;
  }
  // Pure buff or orb utility skills (e.g. Orb of Storms, Frost Bomb, Solar Orb, Sigil of Power)
  if (types.includes("Buff") && !types.includes("Hit")) return true;
  if (types.includes("Orb")) return true;
  if (types.includes("Limit") && types.includes("Cooldown") && !types.includes("Slam")) return true;
  return false;
}

export type ComboFinding = {
  kind: "setup-payoff" | "missing-prerequisite" | "buff-synergy";
  summary: string;
  skills: string[];
};

export type SynergyFinding = {
  kind: "synergy" | "conflict" | "wasted" | "caution";
  source: string;
  summary: string;
};

export type RecoveryProfile = {
  pack: string[];
  boss: string[];
  warnings: string[];
  hasBossRecovery: boolean;
  hasPackRecovery: boolean;
};

export type ResourceCostProfile = {
  baseCost: Record<string, number> | undefined;
  effectiveManaCost?: number;
  effectiveLifeCost?: number;
  manaMultiplierPct: number;
  castTime?: number;
  sanguimancyDoubled: boolean;
};

export function evaluateResourceCost(input: {
  rank?: GemRankFact;
  supportRanks: (GemRankFact | undefined)[];
  castTime?: number;
  hasSanguimancy: boolean;
}): ResourceCostProfile {
  const baseCost = input.rank?.cost;
  let product = 1;
  for (const r of input.supportRanks) {
    if (typeof r?.manaMultiplier === "number" && r.manaMultiplier !== 0) {
      product *= 1 + r.manaMultiplier / 100;
    }
  }
  const manaMultiplierPct = Math.round(product * 100);
  const rawMana = baseCost?.Mana;
  const rawLife = baseCost?.Life;
  const effectiveManaCost =
    typeof rawMana === "number" ? Math.round(rawMana * product) : undefined;
  const baseLife =
    (typeof rawLife === "number" ? rawLife : 0) +
    (input.hasSanguimancy && typeof rawMana === "number" ? rawMana : 0);
  const effectiveLifeCost = baseLife > 0 ? Math.round(baseLife * product) : undefined;
  return {
    baseCost,
    effectiveManaCost,
    effectiveLifeCost,
    manaMultiplierPct,
    castTime: input.castTime,
    sanguimancyDoubled: input.hasSanguimancy && typeof rawMana === "number" && rawMana > 0,
  };
}

export function detectCombos(input: {
  mainName: string;
  mainId?: string;
  mainEffect?: EffectEvidence;
  companionName?: string;
  companionEffect?: EffectEvidence;
  connectedNodes: MechanicsData["nodes"];
}): ComboFinding[] {
  const findings: ComboFinding[] = [];
  const mainText = (input.mainEffect?.description ?? "").toLowerCase();
  const mainTypes = input.mainEffect?.skillTypes ?? [];
  const compText = (input.companionEffect?.description ?? "").toLowerCase();
  const compTypes = input.companionEffect?.skillTypes ?? [];
  const names = input.companionName ? [input.mainName, input.companionName] : [input.mainName];
  const mainLower = input.mainName.toLowerCase();
  const compLower = (input.companionName ?? "").toLowerCase();

  // 1. Impale apply + extract
  const mainExtractsImpale =
    mainLower === "blade vortex" ||
    mainLower === "shadow extraction" ||
    /extract\w*\s+impale/i.test(mainText);
  const compAppliesImpale =
    compLower === "ethereal knives" ||
    compLower === "bonestorm" ||
    /impale/i.test(compText);
  if (mainExtractsImpale && compAppliesImpale) {
    findings.push({
      kind: "setup-payoff",
      summary: `${input.companionName} applies Impales that ${input.mainName} extracts for burst payoff.`,
      skills: names,
    });
  } else if (mainExtractsImpale && !compAppliesImpale) {
    findings.push({
      kind: "missing-prerequisite",
      summary: `${input.mainName} extracts Impales; pair with an Impale applier (e.g. Ethereal Knives or Bonestorm) for full payoff.`,
      skills: [input.mainName],
    });
  }

  // 2. Poison apply + Necrotic Poison conversion
  const mainConvertsPoison =
    mainLower === "viper's bite" ||
    mainLower === "viper\u2019s bite" ||
    mainLower === "cobra lash" ||
    /necrotic poison/i.test(mainText);
  const compAppliesPoison =
    compLower === "viper strike" ||
    compLower === "pestilent volley" ||
    compLower === "ethereal knives" ||
    /poison/i.test(compText);
  if (mainConvertsPoison && compAppliesPoison && !compTypes.includes("Persistent")) {
    findings.push({
      kind: "setup-payoff",
      summary: `${input.companionName} inflicts regular Poison that ${input.mainName} converts into Necrotic Poison.`,
      skills: names,
    });
  } else if (mainConvertsPoison) {
    findings.push({
      kind: "missing-prerequisite",
      summary: `${input.mainName} requires an already-poisoned target to convert regular Poison into Necrotic Poison; open with Viper Strike.`,
      skills: [input.mainName],
    });
  }

  // 3. Stealth setup + Ambush / Stealth-preserving payoff
  const hasStealthSetup =
    compTypes.includes("GrantsStealth") ||
    input.connectedNodes.some((n) => /into the shadows|stealth/i.test(n.name ?? ""));
  if (hasStealthSetup && (mainTypes.includes("DoesNotBreakStealth") || /stealth|ambush/i.test(mainText))) {
    findings.push({
      kind: "setup-payoff",
      summary: `Stealth setup empowers ${input.mainName} without immediately losing ambush positioning.`,
      skills: names,
    });
  }

  // 4. Freeze / Broken Armour / Power Charge consumers
  if (mainTypes.includes("SkillConsumesFreeze")) {
    const compFreezes = compTypes.includes("Cold") || /freeze|chill/i.test(compText);
    findings.push({
      kind: compFreezes ? "setup-payoff" : "missing-prerequisite",
      summary: compFreezes
        ? `${input.companionName} builds Freeze that ${input.mainName} consumes for extra payoff.`
        : `${input.mainName} can consume Freeze; add reliable Freeze buildup to unlock its bonus effect.`,
      skills: compFreezes ? names : [input.mainName],
    });
  }
  if (mainTypes.includes("ConsumesFullyBrokenArmour")) {
    const compBreaks = /armour|break/i.test(compText);
    findings.push({
      kind: compBreaks ? "setup-payoff" : "missing-prerequisite",
      summary: compBreaks
        ? `${input.companionName} supports Armour Break for ${input.mainName}.`
        : `${input.mainName} consumes Fully Broken Armour for guaranteed critical/bonus payoff; include an Armour Break source.`,
      skills: compBreaks ? names : [input.mainName],
    });
  }

  // 5. Curse / Exposure / Warcry / Orb / Herald synergy
  if (input.companionName && input.companionEffect) {
    if (compTypes.includes("AppliesCurse")) {
      findings.push({
        kind: "setup-payoff",
        summary: `${input.companionName} lowers enemy resistances to amplify ${input.mainName} on rares and bosses.`,
        skills: names,
      });
    } else if (compTypes.includes("Warcry") && compTypes.includes("EmpowersOtherSkill")) {
      findings.push({
        kind: "setup-payoff",
        summary: `${input.companionName} empowers upcoming ${input.mainName} attacks.`,
        skills: names,
      });
    } else if (compTypes.includes("Orb") || /exposure/i.test(compText)) {
      findings.push({
        kind: "setup-payoff",
        summary: `${input.companionName} provides sustained area setup or Exposure while casting ${input.mainName}.`,
        skills: names,
      });
    } else if (compTypes.includes("Persistent") && compTypes.includes("Buff")) {
      findings.push({
        kind: "buff-synergy",
        summary: `${input.companionName} provides persistent Spirit-reserved scaling or pack clear alongside ${input.mainName}.`,
        skills: names,
      });
    }
  }

  return findings;
}

export function analyzeSynergiesAndConflicts(input: {
  mainName: string;
  mainId?: string;
  mainEffect?: EffectEvidence;
  mainTypes: Set<string>;
  weaponName?: string;
  weaponFamily?: string;
  supports: { id: string; name: string; effect?: EffectEvidence }[];
  companionName?: string;
  companionEffect?: EffectEvidence;
  connectedNodes: MechanicsData["nodes"];
  ascendancyNodes: MechanicsData["nodes"];
}): SynergyFinding[] {
  const findings: SynergyFinding[] = [];
  const { mainTypes, mainName, mainId } = input;
  const isSpell = mainTypes.has("Spell");
  const isAttack = mainTypes.has("Attack");
  const isHit = mainTypes.has("Hit");
  const isChaosOrPoison =
    mainTypes.has("Chaos") || /poison/i.test(input.mainEffect?.description ?? "");
  const isCold = mainTypes.has("Cold");
  const isLightning = mainTypes.has("Lightning");
  const isPhysical = mainTypes.has("Physical");
  const hasCurse = !!input.companionEffect?.skillTypes?.includes("AppliesCurse");

  const inspectedNodes = input.connectedNodes.length
    ? input.connectedNodes
    : input.ascendancyNodes.filter((n) => n.isNotable);

  for (const node of inspectedNodes) {
    if (!node.name || !node.stats?.length) continue;
    const stats = node.stats.join(" ");
    const lower = stats.toLowerCase();
    const allocated = input.connectedNodes.some((n) => n.hash === node.hash);
    const scope = allocated ? node.name : `${node.name} (available)`;

    // Specific verified Blood Mage checks
    if (node.id === "AscendancyWitch2Notable2_" || /base critical.*spells.*15%/i.test(lower)) {
      if (isSpell && mainId === skills.Bonestorm.id) {
        findings.push({
          kind: "wasted",
          source: scope,
          summary: `${node.name} sets Spell base crit to 15%, which adds nothing because Bonestorm already has 15% base crit.`,
        });
      } else if (isSpell && isHit) {
        findings.push({
          kind: "synergy",
          source: scope,
          summary: `${node.name} raises ${mainName}'s Spell base critical hit chance to 15%.`,
        });
      } else if (isAttack && allocated) {
        findings.push({
          kind: "wasted",
          source: scope,
          summary: `${node.name} applies only to Spells and does not modify ${mainName} attacks.`,
        });
      }
      continue;
    }

    if (node.id === "AscendancyWitch2Notable6" || /leech.*spell damage.*life/i.test(lower)) {
      if (isSpell && isHit) {
        findings.push({
          kind: "synergy",
          source: scope,
          summary: `${node.name} leeches Life from ${mainName} spell hits (active against lone bosses as well as packs).`,
        });
      } else if (isAttack && allocated) {
        findings.push({
          kind: "wasted",
          source: scope,
          summary: `${node.name} only leeches from Spell hits; ${mainName} attacks receive no life leech from it.`,
        });
      }
      continue;
    }

    if (node.id === "AscendancyWitch2Notable8" || /maximum life.*body armour.*energy shield/i.test(lower)) {
      if (allocated) {
        findings.push({
          kind: "caution",
          source: scope,
          summary: `${node.name} requires an Energy Shield Body Armour to grant maximum Life.`,
        });
      }
      continue;
    }

    if (node.id === "AscendancyWitch2Notable5" && allocated && !hasCurse) {
      findings.push({
        kind: "wasted",
        source: scope,
        summary: `${node.name} only affects cursed enemies; no curse skill is currently linked.`,
      });
      continue;
    }

    // Specific verified Assassin checks
    if (node.id === "AscendancyShadow1Notable3" || /cannot inflict non-.*poison.*already/i.test(lower)) {
      if (isChaosOrPoison) {
        findings.push({
          kind: "synergy",
          source: scope,
          summary: `${node.name} makes Poisons deal damage 30% faster with a 50% chance to convert expired Poison into 16s Necrotic Poison.`,
        });
        findings.push({
          kind: "conflict",
          source: scope,
          summary: `${node.name} prevents stacking multiple non-Necrotic Poisons on one target; verify against dual-wield Viper Strike or Building Toxins.`,
        });
      }
      continue;
    }

    if (node.id === "AscendancyShadow1Notable1" || /15% more damage against.*rare.*unique/i.test(lower)) {
      findings.push({
        kind: "synergy",
        source: scope,
        summary: `${node.name} provides 15% more damage directly against Rare and Unique bosses.`,
      });
      continue;
    }

    if (node.id === "AscendancyShadow1Notable2" || /killstreak/i.test(lower)) {
      findings.push({
        kind: "caution",
        source: scope,
        summary: `${node.name} ramps Killstreak on slain enemies (strong in maps, inactive against a lone boss with no adds).`,
      });
      continue;
    }

    // Generic dynamic synergy/mismatch detection from node stat text
    if (!allocated) continue;
    const mentionsSpell = /\bspell/i.test(lower);
    const mentionsAttack = /\battack/i.test(lower);
    const mentionsMinion = /\bminion/i.test(lower);
    if (mentionsSpell && !mentionsAttack && isAttack) {
      findings.push({
        kind: "wasted",
        source: scope,
        summary: `${node.name} scales Spells, which does not apply to ${mainName} attacks.`,
      });
    } else if (mentionsAttack && !mentionsSpell && isSpell) {
      findings.push({
        kind: "wasted",
        source: scope,
        summary: `${node.name} scales Attacks, which does not apply to ${mainName} spells.`,
      });
    } else if (mentionsMinion && !mainTypes.has("Minion")) {
      findings.push({
        kind: "wasted",
        source: scope,
        summary: `${node.name} scales Minions, which does not apply to ${mainName}.`,
      });
    } else if (
      (isLightning && /\blightning\b/i.test(lower)) ||
      (isCold && /\bcold\b|\bfreeze\b/i.test(lower)) ||
      (isPhysical && /\bphysical\b/i.test(lower)) ||
      (isChaosOrPoison && /\bpoison\b|\bchaos\b/i.test(lower)) ||
      (isSpell && mentionsSpell) ||
      (isAttack && mentionsAttack)
    ) {
      findings.push({
        kind: "synergy",
        source: scope,
        summary: `${node.name} directly scales ${mainName} (${node.stats[0].slice(0, 90)}).`,
      });
    }
  }

  // Support conflict & synergy checks
  for (const sup of input.supports) {
    const desc = (sup.effect?.description ?? "").toLowerCase();
    const sName = sup.name;
    const isFire = mainTypes.has("Fire");
    if (/lightning attunement/i.test(sName) && (isCold || /cold/i.test(input.companionName ?? ""))) {
      findings.push({
        kind: "conflict",
        source: sName,
        summary: `${sName} penalizes Cold damage; compare separately if using Cold-infused interactions.`,
      });
    }
    if (/fire attunement/i.test(sName) && (isCold || isLightning) && !isFire) {
      findings.push({
        kind: "conflict",
        source: sName,
        summary: `${sName} adds Fire while penalizing Cold and Lightning damage on ${mainName}.`,
      });
    }
    if (/cold attunement/i.test(sName) && (isFire || isLightning) && !isCold) {
      findings.push({
        kind: "conflict",
        source: sName,
        summary: `${sName} adds Cold while penalizing Fire and Lightning damage on ${mainName}.`,
      });
    }
    if (/inhibitor/i.test(sName)) {
      const blocksElement =
        (/fire inhibitor/i.test(sName) && !isFire) ||
        (/cold inhibitor/i.test(sName) && !isCold) ||
        (/lightning inhibitor/i.test(sName) && !isLightning);
      if (blocksElement) {
        findings.push({
          kind: "wasted",
          source: sName,
          summary: `${sName} inhibits an element that ${mainName} does not natively scale.`,
        });
      }
    }
    if (/brutality/i.test(sName) && (isLightning || isCold || isFire || mainTypes.has("Chaos"))) {
      findings.push({
        kind: "conflict",
        source: sName,
        summary: `${sName} prevents dealing elemental or chaos damage, conflicting with ${mainName}'s non-physical damage.`,
      });
    }
    if (/deliberation/i.test(sName)) {
      findings.push({
        kind: "caution",
        source: sName,
        summary: `${sName} slows movement while casting; verify survivability during boss mechanics.`,
      });
    }
    if (/ballistics/i.test(sName) && mainTypes.has("Projectile")) {
      findings.push({
        kind: "synergy",
        source: sName,
        summary: `${sName} scales projectile speed into projectile damage for ${mainName}.`,
      });
    }
    if (/deadly poison|bursting plague|swift affliction/i.test(sName) && isChaosOrPoison) {
      findings.push({
        kind: "synergy",
        source: sName,
        summary: `${sName} directly amplifies ${mainName}'s Poison damage over time.`,
      });
    }
    if (/considered casting|supercritical|lightning mastery|cold mastery|fire mastery/i.test(sName)) {
      findings.push({
        kind: "synergy",
        source: sName,
        summary: `${sName} directly amplifies ${mainName}'s primary hit or critical scaling.`,
      });
    }
    if (/efficiency/i.test(sName)) {
      findings.push({
        kind: "synergy",
        source: sName,
        summary: `${sName} reduces resource cost pressure per cast or attack.`,
      });
    }
    if (/cannot deal.*damage/i.test(desc) && !/brutality|attunement/i.test(sName)) {
      findings.push({
        kind: "caution",
        source: sName,
        summary: `${sName} restricts one or more damage types; check damage conversion interactions.`,
      });
    }
  }

  // Weapon-to-skill synergy check
  if (
    isSpell &&
    input.weaponFamily &&
    !["Wand", "Staff", "Sceptre"].includes(input.weaponFamily)
  ) {
    findings.push({
      kind: "caution",
      source: input.weaponName ?? input.weaponFamily,
      summary: `${input.weaponFamily} can cast ${mainName}, but lacks native caster spell-level and spell-damage affix pools found on Wands or Staves.`,
    });
  }

  return findings;
}

export function analyzeResourcesAndRecovery(input: {
  mainName: string;
  mainTypes: Set<string>;
  connectedNodes: MechanicsData["nodes"];
  supports: { name: string; effect?: EffectEvidence }[];
  resourceCost: ResourceCostProfile;
  leechStatus?: { status: "compatible" | "incompatible" | "unknown"; reason: string };
  spiritRemaining?: number;
}): RecoveryProfile {
  const pack: string[] = [];
  const boss: string[] = [];
  const warnings: string[] = [];

  for (const node of input.connectedNodes) {
    const text = (node.stats ?? []).join(" ").toLowerCase();
    if (!node.name) continue;
    if (node.id === "AscendancyWitch2Notable3" || /life remnants/i.test(text)) {
      pack.push("Life Remnants drop on kills (pack recovery when collected).");
      boss.push(
        "Life Remnants can drop periodically on critical/hit triggers against bosses, but require safe movement to pick up.",
      );
      warnings.push(
        "Sanguimancy adds a Life cost equal to base Mana cost; fast casting accelerates life drain on lone bosses.",
      );
    }
    if (
      (node.id === "AscendancyWitch2Notable6" || /leech.*spell damage.*life/i.test(text)) &&
      input.mainTypes.has("Spell") &&
      input.mainTypes.has("Hit")
    ) {
      pack.push(`${node.name} leeches Life from ${input.mainName} spell hits.`);
      boss.push(`${node.name} leeches Life directly from ${input.mainName} spell hits against lone bosses.`);
    }
    if (/on kill|killing/i.test(text) && /(recover|life|mana|remnant)/i.test(text)) {
      pack.push(`${node.name} restores resources on kill (mapping only).`);
    }
    if (/recoup/i.test(text)) {
      boss.push(`${node.name} recoups a portion of hit damage taken over time (active on bosses).`);
    }
    if (/mana regeneration|life regeneration/i.test(text)) {
      boss.push(`${node.name} improves sustained regeneration (active in long boss fights).`);
    }
  }

  for (const sup of input.supports) {
    const lower = sup.name.toLowerCase();
    if (lower.startsWith("life leech")) {
      if (input.leechStatus?.status === "compatible") {
        pack.push(`${sup.name} leeches Life from physical attack hits in packs.`);
        boss.push(`${sup.name} can sustain Life on lone bosses if physical attack damage remains after conversion.`);
      } else {
        warnings.push(`${sup.name} requires un-converted physical attack hits; verify remaining physical damage.`);
      }
    }
    if (lower.startsWith("mana leech")) {
      boss.push(`${sup.name} helps sustain Mana on lone bosses if physical attack damage remains.`);
    }
    if (lower.startsWith("efficiency")) {
      boss.push(`${sup.name} lowers Mana/Life cost per use (${input.resourceCost.manaMultiplierPct}% total cost multiplier).`);
    }
  }

  if (input.resourceCost.effectiveLifeCost && input.resourceCost.effectiveLifeCost > 0) {
    warnings.push(
      `Estimated unmodified Life spend: ${input.resourceCost.effectiveLifeCost} Life per use (${input.resourceCost.manaMultiplierPct}% support multiplier). Verify sustained uptime against a lone boss.`,
    );
  }
  if (input.spiritRemaining !== undefined && input.spiritRemaining < 15) {
    warnings.push(
      `Tight Spirit margin (${input.spiritRemaining} Spirit remaining); adding persistent buffs or reservation supports will exceed budget.`,
    );
  }

  const hasPackRecovery = pack.length > 0;
  const hasBossRecovery = boss.length > 0;
  if (hasPackRecovery && !hasBossRecovery) {
    warnings.push(
      "Recovery depends on on-kill effects; lone boss fights without adds will rely on flasks or additional on-hit sustain.",
    );
  } else if (!hasPackRecovery && !hasBossRecovery) {
    warnings.push(
      "No passive or support recovery source verified; plan Life/Mana flasks and sustain gear before endgame.",
    );
  }

  return { pack, boss, warnings, hasBossRecovery, hasPackRecovery };
}

export type DimensionScores = {
  mapping: number;
  bossing: number;
  survivability: number;
  sustainability: number;
  equipmentDependency: number;
  complexity: number;
  progression: number;
  confidence: number;
  overall: number;
};

export type PlayerPreferences = {
  priority?: "balanced" | "mapping" | "bossing";
  defense?: "balanced" | "life" | "es" | "evasion" | "armour" | "hybrid";
  complexity?: "simple" | "moderate" | "complex";
  budget?: "starter" | "mid" | "endgame";
};

const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)));

export function scoreCandidateDimensions(input: {
  mainTypes: Set<string>;
  companionTypes: Set<string>;
  hasCompanion: boolean;
  synergies: SynergyFinding[];
  combos: ComboFinding[];
  recovery: RecoveryProfile;
  unknownCount: number;
  totalChecks: number;
  gemTier: number;
  weaponLevel: number;
  supportAttrTotal: number;
  passivePoints: number;
  ascendancyPoints: number;
  spiritRemaining?: number;
  weaponMatchesSkill: boolean;
  goalMatchCount: number;
  preferredSkill: boolean;
  preferredWeapon: boolean;
  prefs?: PlayerPreferences;
}): DimensionScores {
  const { mainTypes, companionTypes, synergies, combos, recovery, prefs } = input;
  const synergyCount = synergies.filter((s) => s.kind === "synergy").length;
  const conflictCount = synergies.filter((s) => s.kind === "conflict" || s.kind === "wasted").length;
  const setupPayoffCount = combos.filter((c) => c.kind === "setup-payoff").length;
  const buffSynergyCount = combos.filter((c) => c.kind === "buff-synergy").length;
  const missingPrereqCount = combos.filter((c) => c.kind === "missing-prerequisite").length;

  const mapping = clamp(
    48 +
      (mainTypes.has("Area") ? 14 : 0) +
      (mainTypes.has("Projectile") ? 14 : 0) +
      (mainTypes.has("Chains") ? 10 : 0) +
      (companionTypes.has("Herald") || buffSynergyCount > 0 ? 12 : 0) +
      (recovery.hasPackRecovery ? 8 : 0) +
      synergyCount * 4 -
      conflictCount * 8,
  );

  const bossing = clamp(
    45 +
      (mainTypes.has("Hit") ? 10 : 0) +
      (mainTypes.has("Chaos") || mainTypes.has("Lightning") || mainTypes.has("Cold") || mainTypes.has("Physical") ? 6 : 0) +
      setupPayoffCount * 12 +
      (companionTypes.has("AppliesCurse") || companionTypes.has("Warcry") || companionTypes.has("Orb") ? 10 : 0) +
      (recovery.hasBossRecovery ? 14 : -10) +
      synergyCount * 5 -
      missingPrereqCount * 8 -
      conflictCount * 10,
  );

  const survivability = clamp(
    52 +
      (mainTypes.has("RangedAttack") || mainTypes.has("Projectile") || mainTypes.has("Spell") ? 10 : 0) +
      (companionTypes.has("Guard") || companionTypes.has("Buff") ? 8 : 0) +
      (recovery.hasBossRecovery ? 14 : 0) +
      (recovery.hasPackRecovery ? 6 : 0) -
      recovery.warnings.filter((w) => /sanguimancy|slows movement/i.test(w)).length * 8 -
      conflictCount * 6,
  );

  const sustainability = clamp(
    50 +
      (recovery.hasBossRecovery ? 20 : -8) +
      (recovery.hasPackRecovery ? 10 : 0) +
      (input.spiritRemaining === undefined ? 0 : input.spiritRemaining >= 20 ? 10 : 2) -
      recovery.warnings.filter((w) => /drain|relies on|no passive|tight spirit/i.test(w)).length * 8,
  );

  // Higher score = lower gear dependency / easier to gear cleanly.
  const equipmentDependency = clamp(
    80 +
      (input.weaponMatchesSkill ? 12 : -22) -
      Math.max(0, input.weaponLevel - 30) * 0.25 -
      Math.max(0, input.supportAttrTotal - 20) * 0.4 -
      conflictCount * 8,
  );

  // Higher score = better match for requested complexity (default moderate).
  const buttons = 1 + (input.hasCompanion && !companionTypes.has("Persistent") ? 1 : 0) + (setupPayoffCount > 0 ? 1 : 0);
  const targetComplexity = prefs?.complexity ?? "moderate";
  const complexity = clamp(
    targetComplexity === "simple"
      ? buttons <= 1
        ? 92
        : buttons === 2
          ? 70
          : 48
      : targetComplexity === "complex"
        ? buttons >= 3
          ? 92
          : buttons === 2
            ? 78
            : 58
        : buttons === 2
          ? 88
          : 74,
  );

  const progression = clamp(
    88 -
      Math.max(0, input.gemTier - 1) * 2.5 -
      Math.max(0, input.passivePoints - 15) * 0.5 -
      missingPrereqCount * 6,
  );

  const confidence = clamp(
    input.unknownCount === 0
      ? 95
      : Math.max(25, 85 - input.unknownCount * 18 - (input.totalChecks === 0 ? 20 : 0)),
  );

  const wMap = prefs?.priority === "mapping" ? 0.24 : prefs?.priority === "bossing" ? 0.1 : 0.16;
  const wBoss = prefs?.priority === "bossing" ? 0.24 : prefs?.priority === "mapping" ? 0.1 : 0.16;
  const wSurv = prefs?.defense && prefs.defense !== "balanced" ? 0.16 : 0.12;
  const wSust = 0.13;
  const wGear = prefs?.budget === "starter" ? 0.15 : 0.1;
  const wComp = 0.08;
  const wProg = 0.09;
  const wConf = 0.16;
  const totalWeight = wMap + wBoss + wSurv + wSust + wGear + wComp + wProg + wConf;

  const weighted =
    (mapping * wMap +
      bossing * wBoss +
      survivability * wSurv +
      sustainability * wSust +
      equipmentDependency * wGear +
      complexity * wComp +
      progression * wProg +
      confidence * wConf) /
    totalWeight;

  // Bounded goal & preference tie-breakers (equippability alone earns nothing).
  const goalBonus =
    Math.min(4, input.goalMatchCount) * 4 +
    (input.preferredSkill ? 10 : 0) +
    (input.preferredWeapon ? 2 : 0) -
    conflictCount * 5;

  const overall = clamp(weighted + goalBonus);

  return {
    mapping,
    bossing,
    survivability,
    sustainability,
    equipmentDependency,
    complexity,
    progression,
    confidence,
    overall,
  };
}
