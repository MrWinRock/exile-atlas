import { test, expect } from "@playwright/test";
test("review locally, apply a follow-up and keep the weapon lock on provider failure", async ({
  page,
}) => {
  await page.route("**/api/tree", (route) =>
    route.fulfill({ json: { nodes: [], classes: [], edges: [] } }),
  );
  const prompts: unknown[] = [];
  await page.route("**/api/build-intent", (route) => {
    prompts.push(route.request().postDataJSON());
    return route.fulfill({
      json:
        prompts.length === 1
          ? {
              intent: {
                focus: "Dagger combat",
                preference: "Wand",
                skill: "Ethereal Knives",
                simple: null,
              },
            }
          : { intent: { skill: "invalid" } },
    });
  });
  await page.goto("/builds");
  await page.getByRole("button", { name: "Explore builds" }).click();
  const panel = page.getByRole("region", { name: "Compare Blood Mage ideas" });
  const box = panel.getByLabel(/Describe your build/);
  const review = panel.getByRole("button", { name: "Review request" });
  const apply = panel.getByRole("button", { name: "Apply preferences" });
  const first = panel.getByRole("article").first();
  await box.fill("a hybrid with Bonestorm");
  await review.click();
  await expect(first).toContainText("Bloodstorm");
  await apply.click();
  await expect(first).toContainText("Bloodblade");
  expect(prompts).toHaveLength(0);
  await panel.getByLabel("Lock weapon").check();
  await panel.getByLabel("Build level").fill("57");
  await panel.getByLabel(/Use OpenAI/).check();
  await box.fill("switch to throwing knives");
  await review.click();
  await expect(panel.getByText(/Dagger lock kept/)).toBeVisible();
  await apply.click();
  expect(prompts).toEqual([{ prompt: "switch to throwing knives" }]);
  await expect(first).toContainText("Vampire Assassin");
  await expect(panel.getByLabel("Build level")).toHaveValue("57");
  await panel.getByLabel(/Use OpenAI/).check();
  await box.fill("fewer buttons");
  await review.click();
  await expect(panel.getByText(/AI unavailable/)).toBeVisible();
  await apply.click();
  await expect(panel.getByText(/All matching examples/)).toBeVisible();
  await panel.getByRole("button", { name: "Reset preferences" }).click();
  await expect(first).toContainText("Bloodstorm");
});
