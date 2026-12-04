import { expect, test } from "@playwright/test";

test("home renders with the Fathom fonts", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "Fathom" })).toBeVisible();
  const family = await page
    .getByRole("heading", { level: 1 })
    .evaluate((el) => getComputedStyle(el).fontFamily);
  expect(family.toLowerCase()).toContain("silkscreen");
});
