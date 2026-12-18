import { test, expect } from "@playwright/test";
test("Blood Mage preview tracks costs and skill scope independently of draft", async ({ page }) => {
  await page.route("**/api/tree", (r) => r.fulfill({ json: { revision: "other" } }));
  await page.goto("/builds");
  await page.getByRole("button", { name: "Explore builds" }).click();
  const region = page.getByRole("region", { name: "Blood Mage reference" });
  await expect(region.getByText(/historical preview/)).toBeVisible();
  await region.getByRole("button", { name: /Allocate .*Sanguine Tides$/ }).click();
  await expect(region.getByText("4 paid points · 5 allocated")).toBeVisible();
  await expect(region.getByRole("list").getByText(/No spell leech/)).toBeVisible();
  await region.getByLabel("Preview skill").selectOption("Spark");
  await expect(region.getByRole("list").getByText(/Spell hits can now/)).toBeVisible();
  await region.getByRole("button", { name: "Reset preview" }).click();
  await expect(region.getByText("0 paid points · 0 allocated")).toBeVisible();
});
