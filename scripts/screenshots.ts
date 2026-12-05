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
  for (const file of readdirSync("seed/packs").filter((f) =>
    f.endsWith(".json"),
  )) {
    const data = JSON.parse(readFileSync(`seed/packs/${file}`, "utf8")) as {
      prompts: {
        text: string;
        gem: string;
        redHerrings: string[];
        tiers: Record<string, string[]>;
      }[];
    };
    for (const p of data.prompts) {
      // Order matches the run below: plankton, shoal, rare, red herring, deep cut, miss, leviathan.
      book.set(p.text, [
        p.tiers.plankton[0],
        p.tiers.shoal[1],
        p.tiers.rare_catch[2],
        p.redHerrings[0],
        p.tiers.deep_cut[3],
        "",
        p.gem,
      ]);
    }
  }
  return book;
}

async function playDaily(
  page: Page,
  prefix: string,
  book: Map<string, string[]>,
) {
  await page.goto(`${BASE}/daily`);
  await page
    .getByRole("button", { name: /start today's dive|resume/i })
    .waitFor();
  await shot(page, `${prefix}-daily-intro`);
  await page
    .getByRole("button", { name: /start today's dive|resume/i })
    .click();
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
    const next = page.getByRole("button", {
      name: i < 6 ? `Dive ${i + 2} of 7` : "See your results",
    });
    await next.waitFor();
    if (i === 2) {
      await page.waitForTimeout(1400);
      await shot(page, `${prefix}-daily-reveal`);
    }
    await page.waitForTimeout(500);
    await next.click();
  }
  await page.getByRole("heading", { name: /^Krill #/ }).waitFor();
  await page.waitForTimeout(900);
  await shot(page, `${prefix}-daily-results`);
  await page.screenshot({
    path: `${OUT}/${prefix}-daily-results-full.png`,
    fullPage: true,
  });
  await page.goto(`${BASE}/`);
  await page.getByText(/m today/).waitFor();
  await page.waitForTimeout(1200);
  await shot(page, `${prefix}-home-after-daily`);
}

type Size = (typeof SIZES)[number];

/**
 * Rooms on two devices: the host's screen is captured, a second browser
 * joins as the friend. Needs ROOMS_DEV_MEMORY=1 on the dev server (or Supabase).
 */
async function playRooms(
  browser: import("@playwright/test").Browser,
  size: Size,
  book: Map<string, string[]>,
) {
  const make = async () => {
    const ctx = await browser.newContext({
      viewport: size,
      deviceScaleFactor: 2,
      reducedMotion: "no-preference",
    });
    const page = await ctx.newPage();
    await page.addInitScript(() =>
      window.localStorage.setItem("fathom:muted", "true"),
    );
    return { ctx, page };
  };
  for (const mode of ["party", "versus"] as const) {
    const host = await make();
    const friend = await make();
    const h = host.page;
    const f = friend.page;
    await h.goto(`${BASE}/${mode}`);
    await h.getByLabel("Your name").fill("Ana");
    await shot(h, `${size.name}-${mode}-entry`);
    await h.getByRole("button", { name: "Open a room" }).click();
    await h.waitForURL(/\/r\/[A-Z2-9]{5}$/);
    const code = h.url().slice(-5);
    await f.goto(`${BASE}/r/${code}`);
    await f.getByLabel("Your name").waitFor();
    await f.getByLabel("Your name").fill("Bo");
    await shot(f, `${size.name}-${mode}-join-link`);
    await f.getByRole("button", { name: "Join", exact: true }).click();
    await h.getByText("Bo", { exact: true }).waitFor();
    await h.waitForTimeout(400);
    await shot(h, `${size.name}-${mode}-lobby-host`);
    await shot(f, `${size.name}-${mode}-lobby-guest`);
    await h.getByRole("button", { name: "Start" }).click();

    if (mode === "party") {
      await h.getByText("Your turn", { exact: true }).first().waitFor();
      await f.getByText("Ana's turn", { exact: true }).first().waitFor();
      await shot(h, `${size.name}-party-your-turn`);
      await shot(f, `${size.name}-party-watching`);
      await h.locator("#party-answer").fill("zzzz qqq");
      await h.keyboard.press("Enter");
      await h.getByText("Not on the chart").waitFor();
      await shot(h, `${size.name}-party-nope`);
      const text = (await h.locator("h1#party-prompt").textContent()) ?? "";
      await h.locator("#party-answer").fill(book.get(text)?.[0] ?? "");
      await h.keyboard.press("Enter");
      await f.getByText("Your turn", { exact: true }).first().waitFor();
      await shot(f, `${size.name}-party-pass`);
      await f.waitForTimeout(14_000);
      await shot(f, `${size.name}-party-swollen`);
      await h
        .getByRole("heading", { name: /popped/ })
        .waitFor({ timeout: 40_000 });
      await shot(h, `${size.name}-party-pop`);
    } else {
      const prompt = h.locator("h1#versus-prompt");
      await prompt.waitFor();
      await h.waitForTimeout(500);
      await shot(h, `${size.name}-versus-reading`);
      const answer = book.get((await prompt.textContent()) ?? "")?.[2] ?? "";
      await h.waitForTimeout(3000);
      await h.locator("#versus-answer").fill(answer);
      await h.getByRole("button", { name: "Lock in" }).click();
      await h.getByText(/You said/).waitFor();
      await shot(h, `${size.name}-versus-locked`);
      await f
        .locator("#versus-answer")
        .fill(book.get((await prompt.textContent()) ?? "")?.[0] ?? "");
      await shot(f, `${size.name}-versus-answering`);
      await f.getByRole("button", { name: "Lock in" }).click();
      await h.getByRole("heading", { name: "The flip" }).waitFor();
      await h.waitForTimeout(1500);
      await shot(h, `${size.name}-versus-reveal`);
    }
    await host.ctx.close();
    await friend.ctx.close();
  }
}

async function main() {
  const book = answerBook();
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  for (const size of SIZES) {
    const ctx = await browser.newContext({
      viewport: size,
      deviceScaleFactor: 2,
      reducedMotion: "no-preference",
    });
    const page = await ctx.newPage();
    await page.addInitScript(() =>
      window.localStorage.setItem("fathom:muted", "true"),
    );

    await page.goto(`${BASE}/`);
    await page.waitForLoadState("networkidle");
    await shot(page, `${size.name}-home`);

    if (process.env.ONLY_ROOMS === "1") {
      await playRooms(browser, size, book);
      await ctx.close();
      continue;
    }

    await page.goto(`${BASE}/endless`);
    await page.waitForLoadState("networkidle");
    await shot(page, `${size.name}-endless-setup`);

    await page
      .getByRole("button", { name: /start diving|keep diving/i })
      .click();
    await page.getByRole("heading", { level: 1 }).waitFor();
    await page.waitForTimeout(600);
    await shot(page, `${size.name}-game-reading`);
    await page.waitForTimeout(3200);
    await page.getByLabel("Your answer").fill("zzzz qqq");
    await page.getByRole("button", { name: "Drop" }).click();
    await page.getByText("Not an answer").waitFor();
    await shot(page, `${size.name}-game-not-an-answer`);
    const text = (await page.locator("h1#prompt").textContent()) ?? "";
    await page.getByLabel("Your answer").fill(book.get(text)?.[2] ?? "pizza");
    await shot(page, `${size.name}-game-answering`);
    await page.getByRole("button", { name: "Drop" }).click();
    await page.getByRole("button", { name: "Next", exact: true }).waitFor();
    await page.waitForTimeout(1400);
    await shot(page, `${size.name}-reveal`);

    if (process.env.SKIP_ROOMS !== "1") await playRooms(browser, size, book);
    if (process.env.SKIP_DAILY !== "1") await playDaily(page, size.name, book);
    await ctx.close();
  }
  await browser.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
