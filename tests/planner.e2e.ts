import { test, expect } from "@playwright/test";
test("preview, create, complete, undo, persist, snooze and delete", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: /^My tasks/ }).click();
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await expect(page.locator("article")).toHaveCount(5);
  await page.screenshot({ path: "test-results/home.png" });
  await page.keyboard.press("n");
  await page.getByLabel("Title").fill("Check invitation");
  await page.getByRole("combobox", { name: /Priority/ }).selectOption("urgent");
  await page
    .getByRole("dialog")
    .getByText("Add task", { exact: true })
    .last()
    .click();
  await button("Complete Check invitation").click();
  await button("Undo").click();
  await page.reload();
  await page.getByRole("button", { name: /^My tasks/ }).click();
  await button("Task actions Check invitation").click();
  await button("Move up").click();
  await expect(page.locator("article").nth(4)).toContainText(
    "Check invitation",
  );
  await button("Task actions Check invitation").click();
  await button("Snooze").click();
  await button("Snooze").click();
  await expect(page.locator("article")).toHaveCount(5);
  await page.locator("nav").getByText("Snoozed").click();
  await button("Task actions Check invitation").click();
  await button("Wake now").click();
  await page.keyboard.press("/");
  await page.getByRole("textbox", { name: "Search" }).fill("invitation");
  await button("Task actions Check invitation").click();
  await button("Delete task").click();
  await button("Delete task").click();
  await expect(page.getByText("No matching tasks")).toBeVisible();
});
test("manual placement, French dark mode, mobile navigation", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: /^My tasks/ }).click();
  await page
    .getByRole("button", { name: "Task actions Review the onboarding flow" })
    .click();
  await page.getByRole("button", { name: "Move to" }).click();
  await page.getByRole("dialog").getByText("Later").click();
  await page.getByText("Settings").click();
  await page.getByLabel("Language").selectOption("fr");
  await page.getByLabel("Appearance").selectOption("dark");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await page.getByRole("button", { name: "Afficher le menu" }).click();
  await page.locator("nav").getByText("Mes tâches", { exact: false }).click();
  await expect(page.locator("html")).toHaveClass("dark");
  await expect(page.locator("article")).toHaveCount(4);
  await page.screenshot({ path: "test-results/mobile.png" });
  expect(
    await page.evaluate(() => document.body.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await page.getByRole("button", { name: "Afficher le menu" }).click();
  await page.locator("nav").getByText("Plus tard").click();
  await expect(page.getByText("Review the onboarding flow")).toBeVisible();
});
test("command palette, automatic placement and editing", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /^My tasks/ }).click();
  await expect(page.locator("article")).toHaveCount(5);
  await page.keyboard.press("Control+k");
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox").fill("Add task");
  await page.keyboard.press("Enter");
  await dialog.getByLabel("Title").fill("Plan June trip");
  await dialog.getByRole("button", { name: "Add task" }).click();
  await expect(page.locator("h1")).toHaveText("This week");
  await page.getByText("Plan June trip").click();
  await dialog.getByLabel("Title").fill("Plan July trip");
  await dialog.getByRole("combobox", { name: "Plan" }).selectOption("later");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(page.locator("h1")).toHaveText("Later");
  await expect(page.getByText("Plan July trip")).toBeVisible();
});
