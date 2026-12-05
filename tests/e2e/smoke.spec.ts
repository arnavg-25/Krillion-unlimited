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

test("puffer party: crew setup, a refused answer, a pass to the next player", async ({ page }) => {
  const { readdirSync, readFileSync } = await import("node:fs");
  const plankton = new Map<string, string>();
  for (const f of readdirSync("seed/packs").filter((x) => x.endsWith(".json"))) {
    const data = JSON.parse(readFileSync(`seed/packs/${f}`, "utf8")) as {
      prompts: { text: string; tiers: { plankton: string[] } }[];
    };
    for (const p of data.prompts) plankton.set(p.text, p.tiers.plankton[0]);
  }

  await page.goto("/party");
  await page.evaluate(() => localStorage.removeItem("fathom:party"));
  await page.reload();
  const start = page.getByRole("button", { name: /Name at least 2 players/ });
  await expect(start).toBeDisabled();
  await page.getByLabel("Player 1 name").fill("Ana");
  await page.getByLabel("Player 2 name").fill("ana ");
  await expect(page.getByText("Two players share a name")).toBeVisible();
  await page.getByLabel("Player 2 name").fill("Bo");
  await page.getByRole("button", { name: "Start with 2" }).click();

  await expect(page.getByRole("heading", { name: /Pass the phone to Ana/ })).toBeVisible();
  await page.getByRole("button", { name: "Ana: start" }).click();
  const prompt = page.locator("h1#party-prompt");
  await expect(prompt).toBeVisible();

  await page.locator("#party-answer").fill("zzzz qqq");
  await page.keyboard.press("Enter");
  await expect(page.getByText("Not on the chart")).toBeVisible();

  const answer = plankton.get((await prompt.textContent()) ?? "") ?? "";
  await page.locator("#party-answer").fill(answer);
  await page.keyboard.press("Enter");
  await expect(page.getByText(new RegExp(`^Ana: ${answer.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i"))).toBeVisible();
  await expect(page.locator("#party-answer")).toHaveAttribute("placeholder", "Bo, your answer");
  await expect(page.getByRole("heading", { name: /Already said/ })).toBeVisible();
});
