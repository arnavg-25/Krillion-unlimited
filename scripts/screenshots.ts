/**
 * SPEC.md §6 self-check: screenshot the built screens at 375×812 and
 * 1440×900 into /screenshots. Run against a live dev server:
 *   npx tsx scripts/screenshots.ts [baseUrl]
 */
import { mkdirSync } from "node:fs";
import { chromium, type Page } from "@playwright/test";

const BASE = process.argv[2] ?? "http://localhost:3000";
const OUT = "screenshots";
const SIZES = [
  { name: "mobile", width: 375, height: 812 },
  { name: "desktop", width: 1440, height: 900 },
];

async function shot(page: Page, file: string) {
  await page.screenshot({ path: `${OUT}/${file}.png`, fullPage: false });
  console.log(`  ${file}.png`);
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  for (const size of SIZES) {
    const ctx = await browser.newContext({ viewport: size, deviceScaleFactor: 2, reducedMotion: "no-preference" });
    const page = await ctx.newPage();
    await page.addInitScript(() => window.localStorage.setItem("fathom:muted", "true"));

    await page.goto(`${BASE}/`);
    await page.waitForLoadState("networkidle");
    await shot(page, `${size.name}-home`);

    await page.goto(`${BASE}/unlimited`);
    await page.waitForLoadState("networkidle");
    await shot(page, `${size.name}-unlimited-setup`);

    await page.getByRole("button", { name: /start diving|keep diving/i }).click();
    await page.getByRole("heading", { level: 1 }).waitFor();
    await page.waitForTimeout(600);
    await shot(page, `${size.name}-game-reading`);
    await page.waitForTimeout(3200);
    await page.getByLabel("Your answer").fill(process.env.ANSWER ?? "pizza");
    await shot(page, `${size.name}-game-answering`);
    await page.getByRole("button", { name: "Drop" }).click();
    await page.getByRole("button", { name: "Next dive" }).waitFor();
    await page.waitForTimeout(1400);
    await shot(page, `${size.name}-reveal`);
    await ctx.close();
  }
  await browser.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
