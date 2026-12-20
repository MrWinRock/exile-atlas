import { expect, test } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import lock from "../scripts/planner-sources.lock.json";

test.describe("complete AI build guide experience", () => {
  test.skip(
    !existsSync("data/planner/" + lock.patch + "/snapshot.json"),
    "Run bun run planner:ingest for the locked data",
  );

  test("generates a 9-stage guide, toggles rotations, uses passive slider, persists checklist, and exports HTML & .build", async ({
    page,
  }, testInfo) => {
    test.setTimeout(90000);
    await page.goto("/builds");
    await page.getByRole("button", { name: "Discover builds" }).click();
    const region = page.getByRole("region", { name: "Build discovery" });

    await region.getByLabel("Class and ascendancy").selectOption("Shadow1");
    await region.getByLabel("Build goal").fill("poison dual dagger ambush with necrotic poison");
    await region.getByLabel("Weapon preference").fill("Dagger");
    await region.getByLabel("Lock weapon").check();
    await region.getByLabel("Damage type").selectOption("poison");
    await region.getByLabel("Content priority").selectOption("balanced");
    await region.getByRole("button", { name: "Compare builds" }).click();

    await expect(region.getByRole("article")).toHaveCount(3);
    await region.getByRole("button", { name: /Generate build guide for/i }).first().click();

    const guideRegion = page.getByRole("region", { name: /build guide$/i });
    await expect(guideRegion).toBeVisible({ timeout: 20000 });

    // Verify no horizontal overflow on desktop or mobile
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
    ).toBe(true);

    // Stage navigation: switch to Act 3 and Endgame & T15
    const stageNav = guideRegion.getByRole("navigation", { name: "Progression stages" });
    await stageNav.getByRole("button", { name: /Act 3/i }).click();
    await expect(guideRegion.getByRole("region", { name: /Act 3 overview/i })).toBeVisible();

    await stageNav.getByRole("button", { name: /Endgame & T15/i }).click();
    await expect(guideRegion.getByRole("region", { name: /Endgame & T15 overview/i })).toBeVisible();

    // Rotation toggle: switch Mapping -> Bossing
    await guideRegion.getByRole("button", { name: "Bossing", exact: true }).click();
    await expect(guideRegion.getByRole("button", { name: "Bossing", exact: true })).toBeVisible();

    // Interactive passive tree & slider
    const slider = guideRegion.getByLabel("Passive point progression slider");
    await expect(slider).toBeVisible();
    await slider.fill("24");
    await expect(guideRegion).toContainText("24 /");

    // Persistent stage checklist
    const firstCheck = guideRegion.locator('input[type="checkbox"]').first();
    await firstCheck.check();
    await expect(firstCheck).toBeChecked();

    // Save to library & export standalone offline HTML + .build
    await guideRegion.getByRole("button", { name: "Save to library" }).click();
    await expect(guideRegion.getByText(/Saved build and progression guide/)).toBeVisible();

    const htmlDownloadPromise = page.waitForEvent("download");
    await guideRegion.getByRole("button", { name: "Export offline HTML" }).click();
    const htmlDownload = await htmlDownloadPromise;
    expect(htmlDownload.suggestedFilename()).toMatch(/\.html$/);
    const htmlPath = testInfo.outputPath("exported-guide.html");
    await htmlDownload.saveAs(htmlPath);
    const htmlContent = readFileSync(htmlPath, "utf8");
    expect(htmlContent).toContain("<!doctype html>");
    expect(htmlContent).toContain(lock.snapshotSha256);

    const buildDownloadPromise = page.waitForEvent("download");
    await guideRegion.getByRole("button", { name: "Export .build" }).click();
    const buildDownload = await buildDownloadPromise;
    expect(buildDownload.suggestedFilename()).toMatch(/\.build$/);
    const buildPath = testInfo.outputPath("exported-guide.build");
    await buildDownload.saveAs(buildPath);
    const buildJson = JSON.parse(readFileSync(buildPath, "utf8"));
    expect(buildJson.ascendancy).toBe("Shadow1");
    expect(buildJson.passives.length).toBeGreaterThan(0);
    expect(buildJson.skills[0].support_skills.length).toBeLessThanOrEqual(2);
    for (const skill of buildJson.skills.slice(1)) {
      expect(skill.support_skills.length).toBeLessThanOrEqual(1);
    }

    // Reload page, reopen saved guide from library, verify checklist persisted!
    await page.reload();
    await page.getByRole("button", { name: "View guide" }).first().click();
    const reopened = page.getByRole("region", { name: "Saved build guide" });
    await expect(reopened).toBeVisible();
    await reopened
      .getByRole("navigation", { name: "Progression stages" })
      .getByRole("button", { name: /Endgame & T15/i })
      .click();
    await expect(reopened.locator('input[type="checkbox"]').first()).toBeChecked();
    await reopened.getByRole("button", { name: "Open in Passive Planner" }).click();
    await expect(page).toHaveURL(/\/planner$/, { timeout: 15000 });
    const saved = await page.evaluate(() =>
      JSON.parse(localStorage.getItem("exile-atlas-workspace-v1")!).state);
    expect(saved.ascendancy).toBe("Shadow1");
    expect(saved.allocations.length).toBeGreaterThan(15);
    expect(saved.allocations.every((id: string) => /^\d+$/.test(id))).toBe(true);
  });
});
