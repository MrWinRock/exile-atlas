import { expect, test } from "@playwright/test";
import { existsSync } from "node:fs";
import lock from "../scripts/planner-sources.lock.json";

test.describe("snapshot discovery", () => {
  test.skip(
    !existsSync("data/planner/" + lock.patch + "/snapshot.json"),
    "Run bun run planner:ingest for the locked data",
  );
  test("compare, inspect, save a separate draft and edit it", async ({ page }) => {
    test.setTimeout(60000);
    await page.goto("/builds");
    const editor = page.locator('input[name="name"]');
    await editor.fill("Keep this draft");
    await page.getByRole("button", { name: "Discover builds" }).click();
    const section = page.getByRole("region", { name: "Build discovery" });
    await section.getByLabel("Main skill").fill("Blade Vortex");
    await section.getByLabel("Lock weapon").check();
    const request = page.waitForRequest(
      (r) => r.url().endsWith("/api/planner-discovery") && r.method() === "POST",
    );
    await section.getByRole("button", { name: "Compare builds" }).click();
    expect((await request).postDataJSON()).toMatchObject({ useAI: false, lockWeapon: "Dagger" });
    await expect(section.getByRole("article")).toHaveCount(3);
    const card = section.getByRole("article", { name: "Blade Vortex" });
    await expect(card).toContainText("Crone Knife");
    await card.getByText("Inspect skills and passives").click();
    await expect(card).toContainText("Metadata/Items/Gems/SkillGemBladeVortex");
    await expect(card).toContainText("Passive path");
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
    ).toBe(true);
    await card.getByRole("button", { name: "Save Blade Vortex as new draft" }).click();
    await expect(editor).toHaveValue("Keep this draft");
    await expect(page.locator(".build-library .build-list-item")).toHaveCount(1);
    await card.getByRole("button", { name: "Edit draft" }).click();
    await expect(editor).toHaveValue(/Blade Vortex/);
    await editor.fill("My leech experiment");
    await page.getByRole("button", { name: "Save build", exact: true }).click();
    await page.reload();
    await page.getByRole("button", { name: /^My leech experiment Witch2/ }).click();
    await expect(editor).toHaveValue("My leech experiment");
    await expect(page.locator("textarea[name=description]")).toHaveValue(/Discovery snapshot/);
  });
  test("hard conflicts clear old results", async ({ page }) => {
    await page.goto("/builds");
    await page.getByRole("button", { name: "Discover builds" }).click();
    const region = page.getByRole("region", { name: "Build discovery" });
    await region.getByLabel("Main skill").fill("Blade Vortex");
    await region.getByLabel("Lock skill").check();
    await region.getByLabel("Lock weapon").check();
    await region.getByRole("button", { name: "Compare builds" }).click();
    await expect(region.getByRole("article")).toHaveCount(1);
    await region.getByLabel("Weapon preference").fill("Bow");
    await expect(region.getByRole("article")).toHaveCount(0);
    await region.getByRole("button", { name: "Compare builds" }).click();
    await expect(region.getByText(/No match under/)).toBeVisible();
    await expect(region.getByRole("article")).toHaveCount(0);
  });

  test("opt-in quota fallback still allows comparison", async ({ page }) => {
    await page.route("**/api/planner-discovery", async (route) => {
      if (route.request().method() !== "POST") return route.continue();
      const input = route.request().postDataJSON();
      expect(input.useAI).toBe(true);
      const res = await route.fetch({ postData: { ...input, useAI: false } });
      await route.fulfill({ response: res, json: { ...(await res.json()), reason: "budget" } });
    });
    await page.goto("/builds");
    await page.getByRole("button", { name: "Discover builds" }).click();
    const region = page.getByRole("region", { name: "Build discovery" });
    await region.getByLabel("Use AI for this comparison").check();
    await region.getByRole("button", { name: "Compare builds" }).click();
    await expect(region.getByText(/AI quota reached/)).toBeVisible();
    await expect(region.getByRole("article")).toHaveCount(3);
  });
});
