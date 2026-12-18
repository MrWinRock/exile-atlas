import { expect, test } from "@playwright/test";
test("compare, preview and save a separate editable build", async ({ page }) => {
  await page.route("**/api/tree", (r) =>
    r.fulfill({ json: { revision: "other", nodes: [], classes: [], edges: [] } }),
  );
  await page.goto("/builds");
  const name = page.locator('input[name="name"]');
  await name.fill("Untouched");
  await page.getByRole("button", { name: "Explore builds" }).click();
  const region = page.getByRole("region", { name: "Compare Blood Mage ideas" });
  const cards = region.getByRole("article");
  await expect(cards).toHaveCount(3);
  await expect(cards.first()).toContainText("Bloodstorm");
  await region.getByLabel("Lock weapon").check();
  await expect(cards).toHaveCount(2);
  await region.getByLabel("Build level").fill("40");
  await expect(region.getByText(/No reviewed build/)).toBeVisible();
  await region.getByLabel("Build level").fill("41");
  await cards.first().getByText("Gameplay and point order").click();
  await cards.first().getByRole("button", { name: "Preview allocations" }).click();
  await expect(page.getByLabel("Preview skill")).toHaveValue("Bonestorm");
  await expect(page.getByText(/4 paid points/)).toBeVisible();
  await region.getByRole("button", { name: "Save Bloodblade as new draft" }).click();
  await expect(name).toHaveValue("Untouched");
  await expect(region.getByText(/Bloodblade saved/)).toBeVisible();
  await region.getByRole("button", { name: "Save Vampire Assassin as new draft" }).click();
  await page.reload();
  await page.getByRole("button", { name: /^Bloodblade Witch2/ }).click();
  await expect(name).toHaveValue("Bloodblade");
  await name.fill("My hybrid");
  await page.getByRole("button", { name: "Save build", exact: true }).click();
  await page.reload();
  await expect(page.getByRole("button", { name: /^Vampire Assassin Witch2/ })).toBeVisible();
  await page.getByRole("button", { name: /^My hybrid Witch2/ }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export .build" }).click();
  expect((await download).suggestedFilename()).toBe("My_hybrid.build");
});
