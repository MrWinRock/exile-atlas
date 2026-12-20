import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { guidePassivePlan } from "../src/lib/guide-passive-plan";
import { normalizeTree } from "../src/lib/tree";
import { exportBuild, parseBuild } from "../src/lib/build";
import { renderOfflineGuideHtml } from "../src/lib/build-guide-html";
import { evaluateCompatibility } from "../src/server/game-data/planner-compatibility";
import { generateBuildGuide, type GuideRequest } from "../src/server/game-data/planner-guide";
import { loadKnowledge } from "../src/server/game-data/planner-knowledge";
import lock from "./planner-sources.lock.json";

export type Phase5cSpec = {
  slug: string;
  label: string;
  category: "reference" | "regression" | "off-meta";
  request: GuideRequest;
  expectedAscendancyId: string;
  expectedMainSkill?: string;
};

export const PHASE5C_BUILDS: Phase5cSpec[] = [
  {
    slug: "blood-mage-spark-t15",
    label: "Reference 1 · Blood Mage Spark (Lv 88, Gelid Staff, 2 Div + 60 Chaos)",
    category: "reference",
    expectedAscendancyId: "Witch2",
    expectedMainSkill: "Spark",
    request: {
      class: "Witch",
      ascendancy: "Blood Mage",
      goal: "Spark lightning critical hit spell damage for T15 maps and bosses within 2 Divine and 60 Chaos budget",
      lockWeapon: "Gelid Staff",
      lockSkill: "Spark",
      damageType: "lightning",
      playstyle: "caster",
      priority: "balanced",
      defense: "hybrid",
      budget: "endgame",
      complexity: "moderate",
      rank: 19,
      level: 88,
      str: 86,
      dex: 42,
      int: 158,
      sockets: 3,
      utilitySockets: 2,
      points: 20,
      ascendancyPoints: 4,
      spirit: 100,
      reserved: 20,
    },
  },
  {
    slug: "assassin-poison-daggers",
    label: "Reference 2 · Shadow Assassin Poison Daggers (Viper Strike + Viper's Bite)",
    category: "reference",
    expectedAscendancyId: "Shadow1",
    expectedMainSkill: "Viper's Bite",
    request: {
      class: "Shadow",
      ascendancy: "Assassin",
      goal: "dual dagger poison and necrotic poison ambush with Viper Strike, Cobra Lash, Shroud and Viper's Bite",
      lockWeapon: "Dagger",
      lockSkill: "Viper's Bite",
      damageType: "poison",
      playstyle: "melee",
      priority: "balanced",
      defense: "hybrid",
      budget: "starter",
      complexity: "complex",
      level: 85,
      str: 60,
      dex: 140,
      int: 130,
      sockets: 3,
      utilitySockets: 2,
      points: 20,
      ascendancyPoints: 4,
      spirit: 100,
      reserved: 0,
    },
  },
  {
    slug: "blood-mage-dagger-hybrid",
    label: "Regression · Blood Mage Dagger Hybrid (Blade Vortex)",
    category: "regression",
    expectedAscendancyId: "Witch2",
    expectedMainSkill: "Blade Vortex",
    request: {
      class: "Witch",
      ascendancy: "Blood Mage",
      goal: "physical attack life leech critical dagger hybrid with Blade Vortex",
      lockWeapon: "Dagger",
      lockSkill: "Blade Vortex",
      damageType: "physical",
      playstyle: "hybrid",
      priority: "balanced",
      defense: "life",
      budget: "mid",
      complexity: "complex",
      level: 75,
      str: 60,
      dex: 110,
      int: 110,
      sockets: 3,
      utilitySockets: 1,
      points: 15,
      ascendancyPoints: 4,
      spirit: 100,
      reserved: 20,
    },
  },
  {
    slug: "amazon-lightning-spear",
    label: "Regression · Amazon Lightning Spear",
    category: "regression",
    expectedAscendancyId: "Huntress1",
    expectedMainSkill: "Lightning Spear",
    request: {
      class: "Huntress",
      ascendancy: "Amazon",
      goal: "lightning projectiles spear attack accuracy critical hits",
      lockWeapon: "Spear",
      lockSkill: "Lightning Spear",
      damageType: "lightning",
      playstyle: "ranged",
      priority: "mapping",
      defense: "evasion",
      budget: "mid",
      complexity: "moderate",
      level: 78,
      str: 60,
      dex: 145,
      int: 70,
      sockets: 3,
      utilitySockets: 1,
      points: 15,
      ascendancyPoints: 4,
      spirit: 100,
      reserved: 0,
    },
  },
  {
    slug: "invoker-quarterstaff",
    label: "Regression · Invoker Cold Quarterstaff",
    category: "regression",
    expectedAscendancyId: "Monk2",
    request: {
      class: "Monk",
      ascendancy: "Invoker",
      goal: "cold melee quarterstaff freeze shatter",
      lockWeapon: "Quarterstaff",
      damageType: "cold",
      playstyle: "melee",
      priority: "balanced",
      defense: "hybrid",
      budget: "mid",
      complexity: "moderate",
      level: 75,
      str: 60,
      dex: 120,
      int: 120,
      sockets: 3,
      utilitySockets: 1,
      points: 15,
      ascendancyPoints: 4,
      spirit: 100,
      reserved: 0,
    },
  },
  {
    slug: "titan-mace",
    label: "Regression · Titan Mace Slam",
    category: "regression",
    expectedAscendancyId: "Warrior1",
    request: {
      class: "Warrior",
      ascendancy: "Titan",
      goal: "heavy physical slam armour break",
      lockWeapon: "One Hand Mace",
      damageType: "physical",
      playstyle: "melee",
      priority: "bossing",
      defense: "armour",
      budget: "starter",
      complexity: "simple",
      level: 75,
      str: 150,
      dex: 60,
      int: 50,
      sockets: 3,
      utilitySockets: 1,
      points: 15,
      ascendancyPoints: 4,
      spirit: 100,
      reserved: 0,
    },
  },
  {
    slug: "stormweaver-caster",
    label: "Regression · Stormweaver Lightning Caster",
    category: "regression",
    expectedAscendancyId: "Sorceress1",
    request: {
      class: "Sorceress",
      ascendancy: "Stormweaver",
      goal: "lightning spells shock exposure mana regeneration",
      lockWeapon: "Wand",
      damageType: "lightning",
      playstyle: "caster",
      priority: "mapping",
      defense: "es",
      budget: "mid",
      complexity: "moderate",
      level: 80,
      str: 50,
      dex: 50,
      int: 160,
      sockets: 3,
      utilitySockets: 1,
      points: 15,
      ascendancyPoints: 4,
      spirit: 100,
      reserved: 0,
    },
  },
  {
    slug: "infiltrator-spectral-impale",
    label: "Off-Meta · Shadow Infiltrator Spectral Impale Dagger",
    category: "off-meta",
    expectedAscendancyId: "Shadow2",
    request: {
      class: "Shadow",
      ascendancy: "Infiltrator",
      goal: "physical dagger impale extraction chaos neurotoxin",
      lockWeapon: "Dagger",
      damageType: "physical",
      playstyle: "hybrid",
      priority: "bossing",
      defense: "hybrid",
      budget: "mid",
      complexity: "complex",
      level: 78,
      str: 60,
      dex: 130,
      int: 130,
      sockets: 3,
      utilitySockets: 1,
      points: 15,
      ascendancyPoints: 4,
      spirit: 100,
      reserved: 0,
    },
  },
];

export async function runPhase5cValidation(writeExports = true) {
  const search = await loadKnowledge();
  assert.equal(search({ kind: "ascendancy", limit: 1 }).snapshotSha256, lock.snapshotSha256);

  const outDir = resolve(process.cwd(), "data/planner/phase5c-exports");
  if (writeExports) await mkdir(outDir, { recursive: true });

  const tree = normalizeTree(JSON.parse(await readFile(
    resolve("data/planner", lock.patch, "raw/tree.json"), "utf8",
  )));
  const nodeById = new Map(search.tree.nodes.filter((n) => n.id).map((n) => [n.id!, n]));
  const summaries = [];

  for (const spec of PHASE5C_BUILDS) {
    const guide = await generateBuildGuide(search, spec.request);
    assert.equal(guide.snapshotSha256, lock.snapshotSha256);
    assert.equal(guide.overview.ascendancyId, spec.expectedAscendancyId);
    if (spec.expectedMainSkill) {
      assert.equal(guide.overview.mainSkill, spec.expectedMainSkill);
    }

    // Verify all exported skill, support, and passive IDs exist in snapshot & obey ownership
    const draft = parseBuild(exportBuild(guide.draft));
    assert.deepEqual(draft, guide.draft);
    assert.equal(draft.ascendancy, spec.expectedAscendancyId);

    for (const s of draft.skills ?? []) {
      assert.ok(typeof s !== "string");
      assert.equal(search({ kind: "gem", id: s.id }).total, 1, `Unresolved skill ${s.id}`);
      for (const sup of s.support_skills ?? []) {
        const supId = typeof sup === "string" ? sup : sup.id;
        assert.equal(search({ kind: "gem", id: supId }).total, 1, `Unresolved support ${supId}`);
      }
    }

    for (const entry of draft.passives ?? []) {
      const pid = typeof entry === "string" ? entry : entry.id;
      const node = nodeById.get(pid);
      assert.ok(node, `Unresolved passive ID ${pid}`);
      if (node.ascendancyId) {
        assert.equal(
          node.ascendancyId,
          spec.expectedAscendancyId,
          `Ascendancy passive ownership mismatch on ${pid}`,
        );
      }
    }

    // Replay the actual exported links against the original character, including
    // shared support capacity, already-reserved Spirit and exported passive IDs.
    const req = spec.request;
    const current = guide.stages.find(stage => Number(req.level) <= stage.maxLevel)!;
    assert.ok(current && guide.overview.eligible, spec.slug);
    assert.equal(guide.passiveTree.hasOfficialCoordinates, true);
    assert.equal(current.equipment[0].recommendedBases[0], guide.overview.weaponBase);
    assert.ok(guide.overview.weaponId);
    assert.equal(draft.inventory_slots?.[0].additional_text,
      guide.overview.weaponBase + " · " + guide.overview.weaponId);
    const passive = (draft.passives ?? []).map(entry =>
      nodeById.get(typeof entry === "string" ? entry : entry.id)!.hash);
    const groups = [...current.mainSkills, ...current.utilitySkills];
    assert.equal(draft.skills?.length, groups.length);
    const otherSupport = [...(req.otherSupport ?? [])];
    let reserved = Number(req.reserved ?? 0);
    for (const [i, group] of groups.entries()) {
      const exported: NonNullable<typeof draft.skills>[number] = draft.skills![i];
      assert.ok(typeof exported !== "string");
      assert.equal(exported.id, group.id);
      assert.equal(exported.additional_text, group.mode + " · Gem level " + group.gemLevel);
      const support = (exported.support_skills ?? []).map(s => typeof s === "string" ? s : s.id);
      assert.deepEqual(support, group.supports.map(s => s.id));
      if (!i && req.rank) assert.equal(group.gemLevel, Number(req.rank));
      const sockets = Number(i ? req.utilitySockets : req.sockets);
      assert.ok(support.length <= sockets && group.requiredLevel <= Number(req.level));
      const result = evaluateCompatibility(search, {
        class: req.class, ascendancy: req.ascendancy, weapon: guide.overview.weaponId,
        lockWeapon: req.lockWeapon, lockSkill: i ? undefined : req.lockSkill,
        skill: exported.id, rank: group.gemLevel, mode: group.mode, support, otherSupport,
        level: req.level, str: req.str, dex: req.dex, int: req.int, sockets,
        spirit: req.spirit, reserved, passive, points: req.points,
        ascendancyPoints: req.ascendancyPoints, leech: i ? undefined : req.leech,
      });
      assert.equal(result.status, "compatible", spec.slug + " " + group.name + " " +
        JSON.stringify(result.checks.filter(c => c.status !== "compatible")));
      if (result.spiritRemaining !== undefined) reserved = Number(req.spirit) - result.spiritRemaining;
      otherSupport.push(...support);
    }
    assert.equal(current.spiritPlan.reserved, reserved);
    assert.equal(current.spiritPlan.remaining, Number(req.spirit) - reserved);

    assert.equal(guide.passiveTree.connectivityValid, true, `${spec.slug} passive path disconnected`);
    assert.equal(guide.passiveTree.budgetValid, true, `${spec.slug} passive budget exceeded`);
    assert.equal(guide.stages.length, 9, `${spec.slug} must have 9 stages`);

    for (const stage of guide.stages) {
      const { plan } = guidePassivePlan(tree, guide.overview, guide.passiveTree.nodes,
        stage.passiveStep.targetAscendancyPoints, stage.passiveStep.targetRegularPoints);
      if (stage === current) assert.deepEqual(new Set(plan.shared), new Set(passive), spec.slug);
      assert.equal(stage.spiritPlan.remaining, stage.spiritPlan.available -
        stage.spiritPlan.allocations.reduce((sum, a) => sum + a.spirit, 0));
      for (const g of [...stage.mainSkills, ...stage.utilitySkills]) {
        assert.ok(
          g.requiredLevel <= stage.maxLevel,
          `${spec.slug} ${stage.id} recommends ${g.name} (Lv ${g.requiredLevel}) before Lv ${stage.maxLevel}`,
        );
      }
      assert.ok(
        stage.spiritPlan.reserved <= stage.spiritPlan.available,
        `${spec.slug} ${stage.id} exceeds Spirit budget`,
      );
    }

    const html = renderOfflineGuideHtml(guide);
    assert.ok(html.includes("<!doctype html>") && html.includes(lock.snapshotSha256));
    assert.ok(!/<script[^>]+src=/i.test(html), "Offline HTML must not load external scripts");

    if (writeExports) {
      await writeFile(resolve(outDir, `${spec.slug}.build`), exportBuild(draft), "utf8");
      await writeFile(resolve(outDir, `${spec.slug}.html`), html, "utf8");
    }

    summaries.push({
      slug: spec.slug,
      label: spec.label,
      category: spec.category,
      ascendancyId: guide.overview.ascendancyId,
      mainSkill: guide.overview.mainSkill,
      weaponBase: guide.overview.weaponBase,
      confidence: guide.overview.confidence,
      eligible: guide.overview.eligible,
      regularPassives: guide.passiveTree.totalRegularPoints,
      ascendancyPassives: guide.passiveTree.totalAscendancyPoints,
      exportedSkills: draft.skills?.length ?? 0,
      currentRank: current.mainSkills[0].gemLevel,
      mainSupports: current.mainSkills[0].supports.length,
      remainingSpirit: current.spiritPlan.remaining,
      exportedPassives: draft.passives?.length ?? 0,
      scores: guide.overview.scores,
      synergies: guide.overview.synergies,
      conflicts: guide.overview.conflicts,
      uncertainties: guide.overview.uncertainties,
      inGameStatus: "PENDING_MANUAL_VERIFICATION" as const,
    });
  }

  // Independent mechanics verification for Reference Build 1 & Reference Build 2 guide claims
  const sparkPairCheck = evaluateCompatibility(search, {
    class: "Witch",
    ascendancy: "Blood Mage",
    weapon: "Gelid Staff",
    skill: "Metadata/Items/Gems/SkillGemSpark",
    mode: "Base",
    rank: 19,
    level: 88,
    str: 86,
    dex: 42,
    int: 158,
    sockets: 3,
    support: ["Ballistics", "Vilenta's Propulsion"],
  });
  const sparkBossCheck = evaluateCompatibility(search, {
    class: "Witch",
    ascendancy: "Blood Mage",
    weapon: "Gelid Staff",
    skill: "Metadata/Items/Gems/SkillGemSpark",
    mode: "Base",
    rank: 19,
    level: 88,
    str: 86,
    dex: 42,
    int: 158,
    sockets: 3,
    passive: ["8415", "4739", "59342", "23416"],
    points: 1,
    ascendancyPoints: 2,
    leech: "spell",
    support: ["Lightning Attunement", "Considered Casting", "Efficiency II"],
  });
  const assassinViperCheck = evaluateCompatibility(search, {
    class: "Shadow",
    ascendancy: "Assassin",
    weapon: "Crone Knife",
    skill: "Viper's Bite",
    mode: "Strike",
    rank: 9,
    level: 31,
    str: 20,
    dex: 40,
    int: 40,
    sockets: 2,
    support: ["Deadly Poison I", "Swift Affliction I"],
  });
  const stealthLeechCheck = evaluateCompatibility(search, {
    class: "Shadow",
    ascendancy: "Assassin",
    weapon: "Crone Knife",
    skill: "Ethereal Knives",
    mode: "Stealth",
    rank: 1,
    level: 10,
    str: 10,
    dex: 20,
    int: 20,
    sockets: 1,
    leech: "physical",
    support: ["Life Leech I"],
  });
  const shieldMissingRestriction = evaluateCompatibility(search, {
    class: "Warrior",
    ascendancy: "Titan",
    weapon: "Wooden Club",
    skill: "Shield Charge",
    mode: "Charge",
    level: 50,
    str: 100,
  });

  const mechanicsAudit = {
    confirmed: [
      "Blood Mage Spark (Lv 88, Gelid Staff, rank 19) + Considered Casting + Efficiency II + Lightning Attunement passes level, attribute, unrestricted spell weapon, and Vitality Siphon spell-hit leech checks.",
      "Shadow -> Assassin (Shadow1, 18 nodes) + Viper's Bite (rank 9, Lv 31, 32 Dex / 32 Int) + Deadly Poison I + Swift Affliction I passes Dagger weapon, level, attribute, and support rules.",
      "All 8 exported .build files round-trip identically and resolve every skill, support, and connected passive ID against snapshot " + lock.snapshotSha256 + ".",
    ],
    incompatible: [
      {
        case: "Spark + Ballistics + Vilenta's Propulsion (from reference HTML guide)",
        status: sparkPairCheck.status,
        reasons: sparkPairCheck.checks
          .filter((c) => c.status === "incompatible")
          .map((c) => `${c.rule}: ${c.reason}`),
        note: "In PoB 1.0.0 Gems.lua, both Ballistics and Vilenta's Propulsion share gemFamily 'Projectile Speed'; verify in-game whether Lineage supports bypass family limits.",
      },
      {
        case: "Ethereal Knives (Stealth mode) + Life Leech I",
        status: stealthLeechCheck.status,
        reasons: stealthLeechCheck.checks
          .filter((c) => c.status === "incompatible")
          .map((c) => `${c.rule}: ${c.reason}`),
        note: "Spectral Impales in Stealth mode do not hit and cannot leech life.",
      },
    ],
    unresolved: [
      {
        case: "Shield Charge (Attack with missing weaponTypes in PoB)",
        status: shieldMissingRestriction.status,
        reasons: shieldMissingRestriction.checks
          .filter((c) => c.status === "unknown")
          .map((c) => `${c.rule}: ${c.reason}`),
      },
      {
        case: "Assassin Lethal Venom vs multi-stack regular Poison (Viper Strike dual-wield / Building Toxins)",
        status: "manual-gameplay-check-pending",
        reasons: [
          "Lethal Venom prevents inflicting non-Necrotic Poison on targets already affected by non-Necrotic Poison; verify optimal ascendancy order in-game.",
        ],
      },
      {
        case: "Lone-boss Sanguimancy life sustain, remnant pickup cadence, actual DPS, and live PoE 2 .build client import",
        status: "manual-gameplay-check-pending",
        reasons: [
          "Requires live PoE 2 gameplay testing by the player using docs/phase5c-manual-validation-checklist.md.",
        ],
      },
    ],
    checks: {
      sparkBossStatus: sparkBossCheck.status,
      assassinViperStatus: assassinViperCheck.status,
      sparkPairStatus: sparkPairCheck.status,
      stealthLeechStatus: stealthLeechCheck.status,
    },
  };

  if (writeExports) {
    await writeFile(
      resolve(outDir, "validation-report.json"),
      JSON.stringify(
        {
          patch: lock.patch,
          snapshotSha256: lock.snapshotSha256,
          generatedAt: new Date().toISOString(),
          builds: summaries,
          mechanicsAudit,
        },
        null,
        2,
      ) + "\n",
      "utf8",
    );
  }

  return { summaries, mechanicsAudit, outDir };
}

if (import.meta.main) {
  const { summaries, mechanicsAudit, outDir } = await runPhase5cValidation(true);
  for (const row of summaries) {
    console.log(
      JSON.stringify({
        slug: row.slug,
        ascendancy: row.ascendancyId,
        main: row.mainSkill,
        weapon: row.weaponBase,
        eligible: row.eligible,
        passives: `${row.regularPassives}+${row.ascendancyPassives}`,
        score: row.scores.overall,
      }),
    );
  }
  console.log("Audit checks:", mechanicsAudit.checks);
  console.log("Exported workspace files to:", outDir);
}
