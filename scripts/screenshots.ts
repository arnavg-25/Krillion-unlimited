/**
 * SPEC.md §6 self-check: screenshot the built screens at 375×812 and
 * 1440×900 into /screenshots. Run against a live dev server:
 *   npx tsx scripts/screenshots.ts [baseUrl]
 */
import { mkdirSync, readdirSync, readFileSync } from "node:fs";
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

/** prompt text → one answer per tier, so the Daily run lands a spread of tiers. */
function answerBook(): Map<string, string[]> {
  const book = new Map<string, string[]>();
  for (const file of readdirSync("seed/packs").filter((f) => f.endsWith(".json"))) {
    const data = JSON.parse(readFileSync(`seed/packs/${file}`, "utf8")) as {
      prompts: { text: string; gem: string; redHerrings: string[]; tiers: Record<string, string[]> }[];
    };
    for (const p of data.prompts) {
      // Order matches the run below: plankton, shoal, rare, red herring, deep cut, miss, leviathan.
      book.set(p.text, [p.tiers.plankton[0], p.tiers.shoal[1], p.tiers.rare_catch[2], p.redHerrings[0], p.tiers.deep_cut[3], "", p.gem]);
    }
  }
  return book;
}

async function playDaily(page: Page, prefix: string, book: Map<string, string[]>) {
  await page.goto(`${BASE}/daily`);
  await page.getByRole("button", { name: /start today's dive|resume/i }).waitFor();
  await shot(page, `${prefix}-daily-intro`);
  await page.getByRole("button", { name: /start today's dive|resume/i }).click();
  for (let i = 0; i < 7; i++) {
    const heading = page.locator("h1#prompt");
    await heading.waitFor();
    const text = (await heading.textContent()) ?? "";
    if (i === 2) {
      await page.waitForTimeout(600);
      await shot(page, `${prefix}-daily-reading`);
    }
    await page.waitForTimeout(3200);
    const answer = book.get(text)?.[i] ?? "";
    await page.getByLabel("Your answer").fill(answer);
    await page.getByRole("button", { name: answer ? "Drop" : "Pass" }).click();
    const next = page.getByRole("button", { name: i < 6 ? `Dive ${i + 2} of 7` : "See your results" });
    await next.waitFor();
    if (i === 2) {
      await page.waitForTimeout(1400);
      await shot(page, `${prefix}-daily-reveal`);
    }
    await page.waitForTimeout(500);
    await next.click();
  }
  await page.getByRole("heading", { name: /^Fathom #/ }).waitFor();
  await page.waitForTimeout(900);
  await shot(page, `${prefix}-daily-results`);
  await page.screenshot({ path: `${OUT}/${prefix}-daily-results-full.png`, fullPage: true });
  await page.goto(`${BASE}/`);
  await page.getByText(/m today/).waitFor();
  await page.waitForTimeout(1200);
  await shot(page, `${prefix}-home-after-daily`);
}

async function main() {
  const book = answerBook();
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

    if (process.env.SKIP_DAILY !== "1") await playDaily(page, size.name, book);
    await ctx.close();
  }
  await browser.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
