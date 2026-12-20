import { describe, expect, test } from "bun:test";
import { exportBuild, parseBuild } from "@/lib/build";
import { PROGRESSION_STAGE_DEFS } from "@/lib/build-guide";
import { escapeHtml, renderOfflineGuideHtml } from "@/lib/build-guide-html";
import { generateBuildGuide } from "@/server/game-data/planner-guide";
import { guidePassivePlan } from "@/lib/guide-passive-plan";
import { loadPlannerTree, verifiedPlannerTree } from "@/server/game-data/planner-tree";
import { loadKnowledge } from "@/server/game-data/planner-knowledge";

describe("Phase 5B complete progression build guide generation", () => {
  test("generates all 9 progression stages with strict level/Spirit accessibility and connected GGG coordinates", async () => {
    const search = await loadKnowledge();
    const guide = await generateBuildGuide(search, {
      class: "Shadow",
      ascendancy: "Assassin",
      goal: "poison dual dagger ambush with necrotic poison",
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
      int: 120,
      sockets: 3,
      utilitySockets: 1,
      points: 20,
      ascendancyPoints: 4,
      spirit: 100,
      reserved: 0,
    });

    expect(guide.stages).toHaveLength(PROGRESSION_STAGE_DEFS.length);
    expect(guide.stages.map((s) => s.id)).toEqual([
      "act-1",
      "act-2",
      "act-3",
      "act-4",
      "act-5",
      "act-6",
      "early-maps",
      "endgame-t15",
      "pinnacle-boss",
    ]);

    // Viper's Bite requires level 31 (Act 3), so Act 1 & Act 2 MUST use an accessible leveling bridge!
    expect(guide.stages[0].mainSkills[0].name).not.toBe("Viper's Bite");
    expect(guide.stages[0].mainSkills[0].requiredLevel).toBeLessThanOrEqual(15);
    expect(guide.stages[2].mainSkills[0].name).toBe("Viper's Bite");

    // Strict accessibility invariant across ALL 9 stages
    for (const stage of guide.stages) {
      for (const skill of [...stage.mainSkills, ...stage.utilitySkills]) {
        expect(skill.requiredLevel).toBeLessThanOrEqual(stage.maxLevel);
      }
      expect(stage.spiritPlan.reserved).toBeLessThanOrEqual(stage.spiritPlan.available);
      expect(stage.spiritPlan.remaining).toBeGreaterThanOrEqual(0);
      expect(stage.rotations.mapping.length).toBeGreaterThan(0);
      expect(stage.rotations.bossing.length).toBeGreaterThan(0);
      expect(stage.equipment.length).toBeGreaterThan(0);
      expect(stage.checklist.length).toBeGreaterThan(0);
      expect(stage.campaignRewards.length).toBeGreaterThan(0);
    }

    // Passive tree must be connected, within budget, and carry official GGG coordinates
    expect(guide.passiveTree.connectivityValid).toBe(true);
    expect(guide.passiveTree.budgetValid).toBe(true);
    expect(guide.passiveTree.hasOfficialCoordinates).toBe(true);
    expect(guide.passiveTree.totalRegularPoints).toBeGreaterThan(20);
    expect(guide.passiveTree.totalAscendancyPoints).toBeGreaterThan(0);
    expect(guide.passiveTree.nodes.every((n) => Number.isFinite(n.x) && Number.isFinite(n.y))).toBe(true);

    const tree = await loadPlannerTree();
    const { classIndex, plan } = guidePassivePlan(tree, guide.overview, guide.passiveTree.nodes, 4, 14);
    expect(tree.classes.find(c => c.index === classIndex)?.name).toBe("Shadow");
    expect(plan.shared.length).toBeGreaterThan(0);
    expect(() => guidePassivePlan(tree, guide.overview, [
      { ...guide.passiveTree.nodes[0], hash: "missing", isStart: false },
    ], 4, 14)).toThrow("Incomplete");

    // Exported .build draft round-trips cleanly and contains verified IDs
    const roundTrip = parseBuild(exportBuild(guide.draft));
    expect(roundTrip).toEqual(guide.draft);
    expect(roundTrip.ascendancy).toBe("Shadow1");
    expect(roundTrip.passives?.length).toBeGreaterThan(0);
    expect(roundTrip.passives).toHaveLength(guide.passiveTree.nodes.filter(n =>
      !n.isStart && n.order <= (n.ascendancy ? guide.stages[7].ascendancyBudget : guide.stages[7].passiveBudget)
    ).length);
  });

  test("rejects unreviewed tree data and mismatched patches", async () => {
    expect(() => verifiedPlannerTree(Buffer.from("{}"))).toThrow("lock");
    await expect(loadPlannerTree("unknown")).rejects.toThrow("patch");
  });

  test("preserves locked preferences and untouched sections during selective regeneration", async () => {
    const search = await loadKnowledge();
    const initial = await generateBuildGuide(search, {
      class: "Witch",
      ascendancy: "Blood Mage",
      goal: "Spark lightning critical hits for T15 maps and bosses",
      lockWeapon: "Gelid Staff",
      lockSkill: "Spark",
      rank: 19,
      level: 88,
      str: 86,
      dex: 42,
      int: 158,
      sockets: 3,
      utilitySockets: 1,
      points: 10,
      ascendancyPoints: 4,
      spirit: 100,
      reserved: 20,
    });

    const regenerated = await generateBuildGuide(
      search,
      {
        class: "Witch",
        ascendancy: "Blood Mage",
        goal: "Spark lightning critical hits for T15 maps and bosses",
        lockWeapon: "Gelid Staff",
        lockSkill: "Spark",
        rank: 19,
        level: 88,
        str: 86,
        dex: 42,
        int: 158,
        sockets: 3,
        utilitySockets: 1,
        points: 10,
        ascendancyPoints: 4,
        spirit: 100,
        reserved: 20,
        regenerateSection: "rotations",
        existingGuideId: initial.id,
      },
      { existingGuide: initial },
    );

    expect(regenerated.id).toBe(initial.id);
    expect(regenerated.draft).toEqual(initial.draft);
    expect(regenerated.stages[7].equipment[0].recommendedBases).toEqual(["Gelid Staff"]);
    expect(regenerated.stages[7].utilitySkills.every(g => g.supports.length <= 1)).toBe(true);
    expect(regenerated.stages[7].spiritPlan.remaining).toBe(80);
    expect(regenerated.overview.lockedPreferences).toEqual({
      weapon: "Gelid Staff",
      skill: "Spark",
    });
    expect(regenerated.passiveTree).toEqual(initial.passiveTree);
    expect(regenerated.stages[0].equipment).toEqual(initial.stages[0].equipment);
  });

  test("renders self-contained XSS-safe offline HTML guide with interactive slider and print sheets", async () => {
    const search = await loadKnowledge();
    const guide = await generateBuildGuide(search, {
      class: "Witch",
      ascendancy: "Blood Mage",
      goal: "Spark <script>alert(1)</script> lightning critical hits",
      lockWeapon: "Gelid Staff",
      lockSkill: "Spark",
      level: 88,
      str: 86,
      dex: 42,
      int: 158,
      sockets: 2,
      utilitySockets: 1,
      points: 10,
      ascendancyPoints: 4,
      spirit: 100,
      reserved: 20,
    });
    const html = renderOfflineGuideHtml(guide);

    // Self-contained: no external scripts or stylesheets
    expect(html).not.toMatch(/<script[^>]+src=/i);
    expect(html).not.toMatch(/<link[^>]+stylesheet/i);
    // XSS payload must be escaped everywhere
    expect(html).not.toContain("<script>alert(1)</script>");
    expect(escapeHtml("<script>&\"'")).toBe("&lt;script&gt;&amp;&quot;&#39;");
    // Contains interactive controls & print sheets
    expect(html).toContain('id="stage-nav"');
    expect(html).toContain('id="pt-slider"');
    expect(html).toContain("window.print()");
    expect(html).toContain("@media print");
    expect(html).toContain(guide.snapshotSha256);
  });
});
