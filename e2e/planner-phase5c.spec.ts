import { expect, test } from "@playwright/test";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const exportDir = resolve(process.cwd(), "data/planner/phase5c-exports");
const sparkHtml = resolve(exportDir, "blood-mage-spark-t15.html");
const assassinHtml = resolve(exportDir, "assassin-poison-daggers.html");
const screenshotDir = process.env.PHASE5C_SCREENSHOT_DIR;

test.describe("Phase 5C offline HTML guides & UI screenshots", () => {
  test.skip(
    !existsSync(sparkHtml) || !existsSync(assassinHtml),
    "Run bun run planner:validate-5c to generate offline HTML exports",
  );

  for (const [slug, filePath, expectedHeading] of [
    ["blood-mage-spark-t15", sparkHtml, "Blood Mage Spark"],
    ["assassin-poison-daggers", assassinHtml, "Assassin Viper's Bite"],
  ] as const) {
    test(`standalone offline HTML works with network disabled (${slug})`, async ({
      page,
      context,
    }, testInfo) => {
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await context.setOffline(true);
      await page.goto(pathToFileURL(filePath).href);

      await expect(page.locator("h1")).toContainText(expectedHeading);
      // Zero horizontal overflow on desktop & mobile
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
      ).toBe(true);

      // Interactive stage switcher
      await page.locator("#stage-nav button", { hasText: "Act 3" }).click();
      await expect(page.locator("#stage-view h2")).toContainText("Act 3");

      // Rotation toggle
      await page.locator("#rot-boss").click();
      await expect(page.locator("#rot-boss")).toHaveClass(/active/);

      // Interactive passive tree SVG & point slider
      await expect(page.locator("svg.tree-svg circle").first()).toBeVisible();
      await page.locator("#pt-slider").fill("18");
      await expect(page.locator("#pt-val")).toHaveText("18");

      // Checklist interaction
      const firstBox = page.locator('#stage-view input[type="checkbox"]').first();
      await firstBox.check();
      await expect(firstBox).toBeChecked();

      expect(errors).toEqual([]);

      if (screenshotDir) {
        await page.screenshot({
          path: resolve(screenshotDir, `offline-${slug}-${testInfo.project.name}.png`),
          fullPage: false,
        });
      }
    });
  }

  test("captures live Exile Atlas build guide UI screenshots for Blood Mage Spark & Assassin", async ({
    page,
  }, testInfo) => {
    test.setTimeout(90000);
    await page.goto("/builds");
    await page.getByRole("button", { name: "Discover builds" }).click();
    const region = page.getByRole("region", { name: "Build discovery" });

    // Generate Blood Mage Spark T15 guide
    await region.getByLabel("Weapon preference").fill("Gelid Staff");
    await region.getByLabel("Lock weapon").check();
    await region.getByLabel("Main skill").fill("Spark");
    await region.getByLabel("Lock skill").check();
    await region.getByLabel("Build goal").fill("Spark lightning critical hits for T15 maps and bosses");
    await region.getByRole("button", { name: "Compare builds" }).click();
    await region.getByRole("button", { name: /Generate build guide for Spark/i }).click();
    const sparkGuide = page.getByRole("region", { name: /Blood Mage Spark build guide/i });
    await expect(sparkGuide).toBeVisible({ timeout: 20000 });
    await sparkGuide
      .getByRole("navigation", { name: "Progression stages" })
      .getByRole("button", { name: /Endgame & T15/i })
      .click();
    await expect(sparkGuide.getByRole("region", { name: /Endgame & T15 overview/i })).toBeVisible();

    if (screenshotDir) {
      await page.screenshot({
        path: resolve(screenshotDir, `ui-blood-mage-spark-${testInfo.project.name}.png`),
        fullPage: true,
      });
    }

    // Switch back and generate Shadow Assassin Poison Daggers guide
    await sparkGuide.getByRole("button", { name: /Back to comparison/i }).click();
    await region.getByLabel("Class and ascendancy").selectOption("Shadow1");
    await region.getByLabel("Weapon preference").fill("Dagger");
    await region.getByLabel("Main skill").fill("Viper's Bite");
    await region.getByLabel("Build goal").fill("poison dual dagger ambush with necrotic poison");
    await region.getByRole("button", { name: "Compare builds" }).click();
    await region.getByRole("button", { name: /Generate build guide for Viper/i }).click();
    const assassinGuide = page.getByRole("region", { name: /Assassin Viper's Bite build guide/i });
    await expect(assassinGuide).toBeVisible({ timeout: 20000 });
    await assassinGuide
      .getByRole("navigation", { name: "Progression stages" })
      .getByRole("button", { name: /Act 3/i })
      .click();
    await expect(assassinGuide.getByRole("region", { name: /Act 3 overview/i })).toBeVisible();

    if (screenshotDir) {
      await page.screenshot({
        path: resolve(screenshotDir, `ui-assassin-poison-daggers-${testInfo.project.name}.png`),
        fullPage: true,
      });
    }
  });
});
