import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
test("compare Amazon, resolve Spirit shortfall and export a separate trigger draft", async ({
  page,
}) => {
  await page.route("**/api/tree", (r) =>
    r.fulfill({ json: { revision: "other", nodes: [], classes: [], edges: [] } }),
  );
  await page.goto("/builds");
  await page.getByRole("button", { name: "Explore builds" }).click();
  const panel = page.getByRole("region", { name: "Compare Blood Mage ideas" });
  await panel.getByLabel(/Compare Amazon/).check();
  await expect(panel.getByRole("article")).toHaveCount(2);
  await expect(panel.getByText("Huntress · Amazon")).toBeVisible();
  await panel.getByLabel(/Check Cast on Critical/).check();
  const save = panel.getByRole("button", { name: "Save Precision Hunter with Cast on Critical" });
  await expect(save).toBeDisabled();
  await panel.getByLabel("Build level").fill("58");
  await panel.getByLabel("Build Intelligence").fill("103");
  await panel.getByLabel("Build Dexterity").fill("41");
  await panel.getByLabel("Total Spirit").fill("129");
  await panel.getByLabel("Already reserved").fill("30");
  await expect(panel.getByText(/Short by 1 Spirit/)).toBeVisible();
  await expect(save).toBeDisabled();
  await panel.getByRole("button", { name: "Save Precision Hunter as new draft" }).click();
  await panel.getByLabel("Total Spirit").fill("130");
  await expect(panel.getByText(/0 Spirit left/)).toBeVisible();
  await save.click();
  await page.reload();
  await expect(page.getByRole("button", { name: /^Precision Hunter Huntress1/ })).toBeVisible();
  await page
    .getByRole("button", { name: /^Precision Hunter · Cast on Critical Huntress1/ })
    .click();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export .build" }).click();
  const draft = JSON.parse(await readFile(await (await download).path(), "utf8"));
  expect(draft.ascendancy).toBe("Huntress1");
  expect(draft.passives).toHaveLength(4);
  expect(draft.skills[2].id).toBe("Metadata/Items/Gems/SkillGemCastOnCritical");
});
test("coverage and independent ascendancy previews", async ({ page }) => {
  await page.route("**/api/tree", (r) =>
    r.fulfill({ json: { revision: "other", nodes: [], classes: [], edges: [] } }),
  );
  await page.goto("/builds");
  await page.getByRole("button", { name: "Explore builds" }).click();
  await page.getByText(/Partial coverage · 2 of 27/).click();
  await expect(page.getByText("19 / 19", { exact: true })).toBeVisible();
  await expect(page.getByText("No direct nodes")).toBeVisible();
  await page.getByLabel(/Compare Amazon/).check();
  const card = page.getByRole("article").filter({ hasText: "Precision Hunter" });
  await card.getByText("Gameplay and point order").click();
  await card.getByRole("button", { name: "Preview Amazon allocations" }).click();
  const region = page.getByRole("region", { name: "Amazon reference" });
  await expect(region.getByRole("article")).toHaveCount(19);
  await expect(region.getByText("4 paid points · 4 allocated")).toBeVisible();
  await region.getByRole("button", { name: /Allocate .*Penetrate$/ }).click();
  await expect(region.getByText("6 paid points · 6 allocated")).toBeVisible();
  await region.getByLabel("Preview skill").selectOption("Spark");
  await expect(region.getByRole("list").getByText(/added weapon attack damage/)).toBeVisible();
  const pick = page.getByLabel("Preview ascendancy");
  await pick.selectOption("Blood Mage");
  await expect(page.getByText("0 paid points · 0 allocated")).toBeVisible();
  await pick.selectOption("Amazon");
  await expect(region.getByText("6 paid points · 6 allocated")).toBeVisible();
});
