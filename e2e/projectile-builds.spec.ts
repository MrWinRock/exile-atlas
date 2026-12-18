import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
test("switch from bow to spear, inspect Ranger nodes and export a saved draft", async ({
  page,
}) => {
  await page.route("**/api/tree", (r) =>
    r.fulfill({ json: { revision: "other", nodes: [], classes: [], edges: [] } }),
  );
  await page.goto("/builds");
  await page.getByRole("button", { name: "Explore builds" }).click();
  const panel = page.getByRole("region", { name: "Compare Blood Mage ideas" });
  const weapon = panel.getByLabel("Preferred weapon");
  await weapon.selectOption("Bow");
  const cards = panel.getByRole("article");
  await expect(cards).toHaveCount(3);
  await expect(cards.first()).toContainText("Storm Archer");
  await panel.getByLabel("Lock weapon").check();
  await expect(cards).toHaveCount(1);
  await weapon.selectOption("Spear");
  await expect(cards).toHaveCount(2);
  const card = cards.filter({ hasText: "Running Storm" });
  await card.getByText("Gameplay and point order").click();
  await card.getByRole("button", { name: "Preview Pathfinder allocations" }).click();
  const region = page.getByRole("region", { name: "Pathfinder reference" });
  await expect(region.getByText("4 paid points · 4 allocated")).toBeVisible();
  await region.getByText(/Check weapon and support/).click();
  await expect(region.getByLabel("Weapon base")).toHaveValue("Hardwood Spear");
  await region.getByLabel("Skill mode").selectOption("Lightning bolt");
  await expect(region.getByText(/converts all base physical/)).toBeVisible();
  await card.getByRole("button", { name: "Save Running Storm as new draft" }).click();
  await page.reload();
  await page.getByRole("button", { name: /^Running Storm Ranger3/ }).click();
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export .build" }).click();
  const draft = JSON.parse(await readFile(await (await pending).path(), "utf8"));
  expect(draft.ascendancy).toBe("Ranger3");
  expect(draft.skills[0].id).toBe("Metadata/Items/Gems/SkillGemLightningSpear");
  expect(draft.passives).toHaveLength(4);
});
