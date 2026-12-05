import { expect, test } from "@playwright/test";

test("home renders with the Fathom fonts", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "Fathom" })).toBeVisible();
  const family = await page
    .getByRole("heading", { level: 1 })
    .evaluate((el) => getComputedStyle(el).fontFamily);
  expect(family.toLowerCase()).toContain("silkscreen");
});

test("daily dive: intro, first prompt with progress, then a reveal", async ({ page }) => {
  await page.goto("/daily");
  await page.evaluate(() => localStorage.removeItem("fathom:daily"));
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: /Today's Dive/ })).toBeVisible();
  await page.getByRole("button", { name: /start today's dive/i }).click();
  await expect(page.locator("h1#prompt")).toBeVisible();
  await expect(page.getByRole("list", { name: "Today's dives" })).toBeVisible();
  await page.waitForTimeout(3200);
  await page.getByRole("button", { name: "Pass" }).click();
  await expect(page.getByRole("button", { name: "Dive 2 of 7" })).toBeVisible();
});
