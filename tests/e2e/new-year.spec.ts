import { expect, test } from "@playwright/test";
import { newYearList, newYearSeason } from "../../src/lib/season";
import { APP_USER_AGENT } from "./app-agent";
import { audit, openGroup, signIn } from "./helpers";

/** The New Year edition shows itself by date, so this only runs while the night questions are on offer (dates are unit-tested). */
const season = newYearSeason(new Date());
test.skip(!season || !newYearList(season, new Date()).some((q) => q.stage === "night"), "Only from 20 December until the evening of the 31st");

for (const colorScheme of ["light", "dark"] as const) {
  test(`New Year list, ${colorScheme}`, async ({ browser }, info) => {
    const year = season!.year;
    const ctx = await browser.newContext({ viewport: { width: 390, height: 800 }, userAgent: APP_USER_AGENT, colorScheme });
    const page = await ctx.newPage();
    await page.goto("/login");
    await expect(page.getByText(`Call ${year} before it happens.`)).toBeVisible();
    await audit(page, info, `new-year-login-${colorScheme}`, 390);

    // Someone new picks their questions step by step: tick, untick, add their own.
    await page.goto(`/api/test-sign-in?email=${encodeURIComponent(`ny-${colorScheme}-${Date.now()}@example.com`)}&next=/groups`);
    await page.getByLabel("Name").fill("Deniz");
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.getByRole("heading", { name: "First, New Year’s Eve" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Who’ll get drunk first?" })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByText("5 questions on your list")).toBeVisible();
    await audit(page, info, `new-year-night-${colorScheme}`, 390);
    await page.getByRole("button", { name: "Who’ll lose their phone?" }).click();
    await page.getByRole("button", { name: "+ Add your own" }).click();
    await page.getByLabel("Your question").fill("Who’ll cry at midnight?");
    await audit(page, info, `new-year-add-${colorScheme}`, 390);
    await page.getByRole("button", { name: "Add", exact: true }).click();
    await expect(page.getByRole("button", { name: "Who’ll cry at midnight?" })).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("button", { name: "Next: the year ahead" }).click();

    await expect(page.getByRole("heading", { name: "Now the year ahead" })).toBeVisible();
    await page.getByRole("button", { name: "Who’ll get laid first?" }).click();
    await page.getByRole("button", { name: "+ Add your own" }).click();
    await page.getByLabel("Your question").fill("Who’ll move out first?");
    await page.getByRole("radio", { name: "The whole year" }).click();
    await page.getByLabel("Your question").press("Enter");
    await expect(page.getByRole("group", { name: "The whole year" }).getByRole("button", { name: "Who’ll move out first?" })).toBeVisible();
    await audit(page, info, `new-year-year-${colorScheme}`, 390);
    await page.getByRole("button", { name: "Next: invite your friends" }).click();

    // Going back keeps everything; then name the group and send.
    await page.getByRole("button", { name: "← Back" }).click();
    await expect(page.getByRole("button", { name: "Who’ll get laid first?" })).toHaveAttribute("aria-pressed", "false");
    await page.getByRole("button", { name: "Next: invite your friends" }).click();
    await expect(page.getByText("7 questions on your list")).toBeVisible();
    await page.getByLabel("Group name").fill("Uni crew");
    await audit(page, info, `new-year-group-step-${colorScheme}`, 390);
    await page.getByRole("button", { name: "Invite on WhatsApp" }).click();
    await page.waitForURL(/\/groups\/[0-9a-f-]{36}\?list=whatsapp/);
    await expect(page.getByText(`Your ${year} list is live`)).toBeVisible();
    await expect(page.locator(".call")).toHaveCount(7);
    // Times are the phone's: picks for the night close at 21:00 there, and the group shows it that way.
    await expect(page.getByText("Pick by 31 Dec, 21:00").first()).toBeVisible();
    for (const text of ["Who’ll get the first text after midnight?", "Who’ll cry at midnight?", "Who’ll move out first?"]) await expect(page.getByText(text)).toBeVisible();
    await expect(page.getByText("Who’ll get laid first?")).toHaveCount(0);
    await audit(page, info, `new-year-list-posted-${colorScheme}`, 390);
    // The WhatsApp button carries the message and the group's link.
    const href = decodeURIComponent((await page.getByRole("link", { name: "Invite on WhatsApp" }).getAttribute("href"))!);
    expect(href).toMatch(new RegExp(`^https://wa\\.me/\\?text=I started our ${year} predictions 👀 Who’ll get the first text after midnight\\? Make your picks: http.+/join/[A-Za-z0-9_-]{22}$`));
    const invite = href.slice(href.indexOf("http", 10));
    // No share sheet in this browser, so "another way" shows the link to copy.
    await page.getByRole("button", { name: "Send another way" }).click();
    await expect(page.locator(".send-call .invite")).toHaveText(invite);

    // A friend opens the link: who invited them, the questions, one button. Then they're an answer themselves.
    const friend = await (await browser.newContext({ viewport: { width: 390, height: 800 }, userAgent: APP_USER_AGENT, colorScheme })).newPage();
    await friend.goto(`/api/test-sign-in?email=${encodeURIComponent(`ny-friend-${colorScheme}-${Date.now()}@example.com`)}&next=${encodeURIComponent(new URL(invite).pathname)}`);
    await friend.getByLabel("Name").fill("Burcu");
    await friend.getByRole("button", { name: "Continue" }).click();
    await expect(friend.getByRole("heading", { name: `Deniz invited you to Uni crew’s ${year} predictions` })).toBeVisible();
    await expect(friend.locator(".invite-list li")).toHaveCount(7);
    await audit(friend, info, `new-year-invite-${colorScheme}`, 390);
    await friend.getByRole("button", { name: "Join and make my picks" }).click();
    await friend.waitForURL(/\/groups\/[0-9a-f-]{36}$/);
    const first = friend.locator(".call", { hasText: "Who’ll get the first text after midnight?" });
    await first.getByRole("button", { name: /Deniz/ }).click();
    await expect(first.getByRole("button", { name: /Deniz, your pick/ })).toBeVisible();
    await expect(first.getByRole("button", { name: /Burcu/ })).toBeVisible();
    await audit(friend, info, `new-year-friend-${colorScheme}`, 390);

    // An existing group (one per run of this test, since the card goes away once the list is posted).
    await signIn(page);
    await openGroup(page, colorScheme === "light" ? "Demo flat" : "Çılgın Kuzenler");
    await audit(page, info, `new-year-group-${colorScheme}`, 390);
    await page.getByRole("button", { name: `Start our ${year} list` }).click();
    const sheet = page.getByRole("dialog", { name: `Our ${year} list` });
    await audit(page, info, `new-year-sheet-${colorScheme}`, 390);
    await sheet.getByRole("button", { name: "Next: the year ahead" }).click();
    await sheet.getByRole("button", { name: `Post our ${year} list` }).click();
    await expect(sheet).toBeHidden();
    await expect(page.locator(".call", { hasText: "Who’ll get drunk first?" }).getByRole("button", { name: "Ada", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: `Start our ${year} list` })).toHaveCount(0);
    await ctx.close();
  });
}
