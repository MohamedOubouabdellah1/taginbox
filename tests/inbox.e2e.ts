import { test, expect } from "@playwright/test";
for (const mobile of [false, true])
  for (const scheme of ["light", "dark"] as const)
    test(`inbox ${mobile ? "mobile" : "desktop"} ${scheme}`, async ({
      page,
    }) => {
      const width = mobile ? 390 : 1360;
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto("/");
      const capture = async (name: string) => {
        await page.evaluate(() => document.fonts.ready);
        expect(
          await page.evaluate(() => document.body.scrollWidth),
        ).toBeLessThanOrEqual(width);
        await page.screenshot({
          path: `test-results/${width}-${scheme}-${name}.png`,
        });
      };
      const visit = async (name: string) => {
        if (mobile)
          await page.getByRole("button", { name: "Toggle sidebar" }).click();
        await page
          .locator("nav button")
          .filter({ hasText: name })
          .first()
          .click();
      };
      await expect(page.getByText("3 days late")).toBeVisible();
      await capture("home");
      await page.keyboard.press("r");
      await expect(page.getByRole("status")).toContainText("GitHub");
      await visit("GitHub");
      await expect(
        page.getByText("Other mentions", { exact: false }).last(),
      ).toBeVisible();
      await page.getByTitle("Cards", { exact: true }).click();
      await capture("github");
      await visit("ClickUp");
      await expect(page.locator("article")).toHaveCount(3);
      await capture("sprints");
      await page
        .getByRole("button", { name: "Add to my tasks" })
        .first()
        .click();
      await expect(page.getByText("In my tasks")).toHaveCount(1);
      await page.getByLabel("Assignee", { exact: true }).selectOption("free");
      await expect(page.locator("article")).toHaveCount(1);
      await page.reload();
      await visit("ClickUp");
      await expect(page.getByLabel("Assignee", { exact: true })).toHaveValue(
        "free",
      );
      await page.getByRole("button", { name: /My tags/ }).click();
      await capture("tags");
      await visit("My tasks");
      await capture("planner");
      await visit("Connections");
      await expect(page.getByRole("dialog")).toContainText("Connected as");
      await capture("connections");
      await page.keyboard.press("Escape");
      await visit("Settings");
      await capture("settings");
    });
test("combines lists and statuses and flags a missing default", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator("nav button").filter({ hasText: "ClickUp" }).click();
  await page.locator("summary").first().click();
  await page.getByLabel("Release 03").check();
  await expect(page.getByText(/No “ready for dev”/)).toContainText(
    "Release 03",
  );
  await page.keyboard.press("Escape");
  await page.locator("summary").last().click();
  await page.getByLabel("queued").check();
  await expect(page.locator("article")).toHaveCount(4);
  await page.keyboard.press("Escape");
  await page.reload();
  await page.locator("nav button").filter({ hasText: "ClickUp" }).click();
  await expect(page.locator("article")).toHaveCount(4);
});
