import { describe, expect, test } from "bun:test";
import { runPhase5cValidation } from "../scripts/verify-planner-phase5c";

describe("Phase 5C reference and regression build validation", () => {
  test("validates Reference 1 (Blood Mage Spark), Reference 2 (Assassin Poison Daggers), and 6 cross-class regression builds", async () => {
    const { summaries, mechanicsAudit } = await runPhase5cValidation(false);

    expect(summaries).toHaveLength(8);
    expect(summaries.every((s) => s.eligible)).toBe(true);
    expect(summaries.every((s) => s.inGameStatus === "PENDING_MANUAL_VERIFICATION")).toBe(true);

    const spark = summaries.find((s) => s.slug === "blood-mage-spark-t15")!;
    expect(spark.mainSkill).toBe("Spark");
    expect(spark.weaponBase).toBe("Gelid Staff");
    expect(spark.currentRank).toBe(19);
    expect(spark.mainSupports).toBe(3);
    expect(spark.remainingSpirit).toBe(80);
    expect(spark.regularPassives).toBeGreaterThan(20);
    expect(spark.ascendancyPassives).toBeGreaterThan(0);

    const assassin = summaries.find((s) => s.slug === "assassin-poison-daggers")!;
    expect(assassin.ascendancyId).toBe("Shadow1");
    expect(assassin.mainSkill).toBe("Viper's Bite");
    expect(assassin.conflicts.some((c) => /Lethal Venom/i.test(c))).toBe(true);

    // Confirmed, incompatible, and unresolved mechanics are tracked separately
    expect(mechanicsAudit.confirmed.length).toBeGreaterThanOrEqual(3);
    expect(mechanicsAudit.incompatible.length).toBeGreaterThanOrEqual(2);
    expect(mechanicsAudit.unresolved.length).toBeGreaterThanOrEqual(3);
    expect(mechanicsAudit.checks.sparkBossStatus).toBe("compatible");
    expect(mechanicsAudit.checks.assassinViperStatus).toBe("compatible");
    expect(mechanicsAudit.checks.sparkPairStatus).toBe("incompatible");
    expect(mechanicsAudit.checks.stealthLeechStatus).toBe("incompatible");
  });
});
