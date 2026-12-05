import { expect, test } from "@playwright/test";

test("home renders with the Krill fonts", async ({ page }) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { level: 1, name: /^Krill/ }),
  ).toBeVisible();
  const family = await page
    .getByRole("heading", { level: 1 })
    .evaluate((el) => getComputedStyle(el).fontFamily);
  expect(family.toLowerCase()).toContain("silkscreen");
});

test("daily dive: intro, first prompt with progress, then a reveal", async ({
  page,
}) => {
  await page.goto("/daily");
  await page.evaluate(() => localStorage.removeItem("fathom:daily"));
  await page.reload();
  await expect(
    page.getByRole("heading", { level: 1, name: /Today's Dive/ }),
  ).toBeVisible();
  await page.getByRole("button", { name: /start today's dive/i }).click();
  await expect(page.locator("h1#prompt")).toBeVisible();
  await expect(page.getByRole("list", { name: "Today's dives" })).toBeVisible();
  await page.waitForTimeout(3200);
  await page.getByRole("button", { name: "Pass" }).click();
  await expect(page.getByRole("button", { name: "Dive 2 of 7" })).toBeVisible();
});

function planktonBook() {
  return import("node:fs").then(({ readdirSync, readFileSync }) => {
    const book = new Map<string, string>();
    for (const f of readdirSync("seed/packs").filter((x) =>
      x.endsWith(".json"),
    )) {
      const data = JSON.parse(readFileSync(`seed/packs/${f}`, "utf8")) as {
        prompts: { text: string; tiers: { plankton: string[] } }[];
      };
      for (const p of data.prompts) book.set(p.text, p.tiers.plankton[0]);
    }
    return book;
  });
}

/** Host opens a room, a friend joins by code in a second browser. Needs ROOMS_DEV_MEMORY=1 (or Supabase). */
async function openRoom(
  browser: import("@playwright/test").Browser,
  mode: "party" | "versus",
) {
  const host = await (await browser.newContext()).newPage();
  const friend = await (await browser.newContext()).newPage();
  await host.goto(`/${mode}`);
  await host.getByLabel("Your name").fill("Ana");
  await host.getByRole("button", { name: "Open a room" }).click();
  await host.waitForURL(/\/r\/[A-Z2-9]{5}$/);
  const code = host.url().slice(-5);
  await friend.goto(`/${mode}`);
  await friend.getByLabel("Your name").fill("Bo");
  await friend.getByLabel("Room code").fill(code.toLowerCase());
  await friend.getByRole("button", { name: "Join", exact: true }).click();
  await friend.waitForURL(new RegExp(`/r/${code}$`));
  await expect(host.getByText("Bo", { exact: true })).toBeVisible();
  return { host, friend, code };
}

test("puffer party room: two devices, a refused answer, a pass to the next player", async ({
  browser,
}) => {
  const book = await planktonBook();
  const { host, friend } = await openRoom(browser, "party");
  await host.getByRole("button", { name: "Start" }).click();

  await expect(
    host.getByText("Your turn", { exact: true }).first(),
  ).toBeVisible();
  await expect(
    friend.getByText("Ana's turn", { exact: true }).first(),
  ).toBeVisible();
  await expect(friend.locator("#party-answer")).toHaveCount(0);

  await host.locator("#party-answer").fill("zzzz qqq");
  await host.keyboard.press("Enter");
  await expect(host.getByText("Not on the chart")).toBeVisible();

  const text = (await host.locator("h1#party-prompt").textContent()) ?? "";
  await host.locator("#party-answer").fill(book.get(text) ?? "");
  await host.keyboard.press("Enter");
  await expect(
    friend.getByText("Your turn", { exact: true }).first(),
  ).toBeVisible();
  await expect(
    host.getByText("Bo's turn", { exact: true }).first(),
  ).toBeVisible();
  await expect(
    friend.getByRole("heading", { name: /Already said/ }),
  ).toBeVisible();
});

test("versus room: answers stay hidden until both lock in, then flip together", async ({
  browser,
}) => {
  const book = await planktonBook();
  const { host, friend } = await openRoom(browser, "versus");
  await host.getByRole("button", { name: "3", exact: true }).click();
  await host.getByRole("button", { name: "Start" }).click();

  const prompt = host.locator("h1#versus-prompt");
  await expect(prompt).toBeVisible();
  await expect(friend.locator("h1#versus-prompt")).toHaveText(
    (await prompt.textContent()) ?? "",
  );
  const answer = book.get((await prompt.textContent()) ?? "") ?? "";

  await expect(host.getByRole("button", { name: "Lock in" })).toBeDisabled();
  await host.locator("#versus-answer").fill(answer);
  await expect(host.getByRole("button", { name: "Lock in" })).toBeEnabled({
    timeout: 5_000,
  });
  await host.getByRole("button", { name: "Lock in" }).click();
  await expect(host.getByText(`You said: ${answer}`)).toBeVisible();
  await expect(friend.getByText(answer)).toHaveCount(0);

  await friend.locator("#versus-answer").fill("zzzz qqq");
  await friend.getByRole("button", { name: "Lock in" }).click();
  await expect(friend.getByText("Not an answer. Keep fishing.")).toBeVisible();
  await friend.locator("#versus-answer").fill(answer);
  await friend.getByRole("button", { name: "Lock in" }).click();
  await expect(friend.getByRole("heading", { name: "The flip" })).toBeVisible();
  await expect(host.getByRole("heading", { name: "The flip" })).toBeVisible();
});
