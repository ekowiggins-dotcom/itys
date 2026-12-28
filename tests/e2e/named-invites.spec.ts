import { test, expect, type Page } from "@playwright/test";
import { APP_USER_AGENT } from "./app-agent";
import { audit, signIn } from "./helpers";
import { newYearSeason, newYearList } from "../../src/lib/season";

test("tap to join, extra name approval and a private step in the year round", async ({ browser }, info) => {
  test.setTimeout(140_000);
  const opts = { viewport: { width: 390, height: 844 }, userAgent: APP_USER_AGENT, deviceScaleFactor: 2 };
  const ctx = await browser.newContext(opts);
  const page = await ctx.newPage();
  // Copy into the test page only. Don't touch the real clipboard or open the share sheet.
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", { value: { writeText: async (v: string) => {
      document.body.dataset.testCopy = v;
    } } });
  });
  const btn = (p: Page, name: string) => p.getByRole("button", { name, exact: true });
  const signup = async (p: Page, name: string, next = "/groups") => {
    await signIn(p, `named-${name}-${Date.now()}@example.com`, next);
    await p.getByLabel("Name", { exact: true }).fill(name);
    await btn(p, "Continue").click();
  };
  const shot = async (p: Page, name: string, anchor: string) => {
    await p.locator(anchor).first().evaluate((e) => e.scrollIntoView({ block: "center", behavior: "instant" }));
    await p.waitForTimeout(280);
    await info.attach(name, { body: await p.screenshot({ style: "nextjs-portal { display:none !important }" }), contentType: "image/png" });
  };
  await signup(page, "Ada");
  const season = newYearSeason(new Date());
  const list = season && newYearList(season, new Date()).length >= 2;
  const secret = "Will Maya finish her first marathon?";
  await expect(page.getByRole("heading", { name: "Who’s in your group?" })).toBeVisible();
  await expect(page.getByRole("tab", { name: /New Year/ })).toHaveCount(0);
  await page.getByLabel("Group name").fill("Weekend crew");
  for (const name of ["Maya", "Leo"]) {
    await page.getByLabel("Friend’s name").fill(name);
    await btn(page, "Add").click();
  }
  await audit(page, info, "formation", 390);
  await shot(page, "01-names", ".formation");
  await btn(page, "Choose questions →").click();
  await expect(page.locator(".group-link")).toHaveCount(0);
  if (list) await shot(page, "15-pick", ".setup-steps");
  if (list) {
    if (await page.getByRole("tab", { name: String(season.year) }).count()) await page.getByRole("tab", { name: String(season.year) }).click();
    await btn(page, "+ Add your own").click();
    await page.getByLabel("Your question").fill(secret);
    await btn(page, "Custom end date").click();
    await page.getByLabel("End date", { exact: true }).fill(`${season.year}-06-30`);
    await page.getByRole("button", { name: /Choose answers/ }).click();
    await page.getByRole("radio", { name: "Yes or no" }).check();
  } else {
    await page.getByLabel("Your call").fill(secret);
  }
  await btn(page, "Yes").click();
  await page.getByLabel("Who is it about?").selectOption({ label: "Maya" });
  await shot(page, "02-tag", ".friend-question");
  if (list) {
    await btn(page, "Add question").click();
    await btn(page, "← Edit group").click();
    await expect(page.getByLabel("Group name")).toHaveValue("Weekend crew");
    await expect(page.getByText("Tagged in a question")).toBeVisible();
    await btn(page, "Choose questions →").click();
    await page.getByRole("button", { name: /Review questions/ }).click();
    await expect(page.getByText(/Hidden from Maya/)).toBeVisible();
  }
  await btn(page, "Continue to invites →").click();
  await page.waitForURL(/\/groups\/[0-9a-f-]{36}\/group\?invite=1$/);
  const url = page.url().split("/group?")[0];
  const wa = decodeURIComponent((await page.getByRole("link", { name: "WhatsApp" }).getAttribute("href"))!);
  const shared = wa.slice(wa.indexOf("/join/"));
  const details = (name: string) => page.locator(".personal-invite", { hasText: name });
  await expect(page.locator(".group-link .invite")).toHaveText(new URL(shared, page.url()).href);
  await audit(page, info, "invite-manager", 390);
  await shot(page, "03-invites", ".setup-steps");
  await page.getByText(/Personal links \(/).click();
  await details("Maya").locator("summary").click();
  await details("Maya").getByRole("button", { name: "Copy link" }).click();
  await page.getByText(/Personal links \(/).click();
  const oldPersonal = new URL((await page.locator("body").getAttribute("data-test-copy"))!).pathname;
  expect(wa).not.toContain("code");
  expect(wa).not.toContain("marathon");
  expect(oldPersonal).not.toEqual(shared);
  const lctx = await browser.newContext({ ...opts, colorScheme: "dark", viewport: { width: 320, height: 710 } });
  const leo = await lctx.newPage();
  await signup(leo, "Leo", shared);
  await expect(btn(leo, "Leo")).toBeVisible();
  await expect(leo.getByLabel("Your private code")).toHaveCount(0);
  for (const text of ["marathon", oldPersonal]) expect(await leo.content()).not.toContain(text);
  await audit(leo, info, "select-name", 320);
  await shot(leo, "04-choose", ".who-joins");
  // Before a pick Leo can fix his own mistake. After a pick the admin must help.
  await btn(leo, "Maya").click();
  await leo.waitForURL(url);
  expect(await leo.content()).not.toContain("marathon");
  const wrong = btn(leo, "Wrong name?");
  await expect(leo.locator(".my-name")).toContainText("Playing as Maya");
  await shot(leo, "16-wrong", ".my-name");
  await wrong.click();
  await expect(btn(leo, "Play as Leo")).toBeVisible();
  await audit(leo, info, "change-name", 320);
  await shot(leo, "17-choose", "dialog[open]");
  await btn(leo, "Cancel").click();
  await expect(leo.locator(".my-name")).toContainText("Playing as Maya");
  await wrong.click();
  await btn(leo, "Play as Leo").click();
  await expect(leo.locator(".my-name")).toContainText("Playing as Leo");
  await expect(leo.locator("dialog[open]")).toHaveCount(0);
  await shot(leo, "18-fixed", ".my-name");
  // Check the server response too, including the serialized data for the year round.
  expect(await leo.content()).not.toContain("marathon");
  expect(await (await leo.reload())!.text()).not.toContain("marathon");
  // Reproduce the alternative path: a pick was saved while using the wrong name.
  await wrong.click();
  await btn(leo, "Play as Maya").click();
  await expect(leo.locator(".my-name")).toContainText("Playing as Maya");
  if (list) {
    await leo.locator("#year-panel").getByRole("button", { name: "Ada", exact: true }).click();
    await expect(wrong).toHaveCount(0);
    await leo.goto(url + "/group");
    await expect(leo.getByText(/ask the group admin to reset it/)).toBeVisible();
    await shot(leo, "19-locked", ".list");
    await expect(wrong).toHaveCount(0);
  }
  await page.reload();
  const reset = btn(page, "Reset name for Maya");
  await expect(reset).toBeVisible();
  await expect(page.getByText("Profile · Leo")).toBeVisible();
  await shot(page, "13-reset", ".selected-member");
  page.once("dialog", async (d) => d.accept());
  await reset.click();
  await expect(reset).toHaveCount(0);
  await expect(page.locator(".group-link .invite")).toHaveText(new URL(shared, page.url()).href);
  await leo.goto("/groups");
  const retry = leo.getByRole("link", { name: "Choose your name again" });
  await expect(retry).toHaveAttribute("href", shared);
  await shot(leo, "14-retry", ".join-wait");
  await retry.click();
  await expect(btn(leo, "Maya")).toBeVisible();
  await btn(leo, "Leo").click();
  await leo.waitForURL(url);
  await expect(leo.getByText(/Waiting for Ada/)).toHaveCount(0);
  if (list) await expect(wrong).toHaveCount(0);
  if (list) {
    await expect(leo.getByRole("tab", { name: String(season.year) })).toHaveAttribute("aria-selected", "true");
    await leo.getByRole("tab", { name: "All calls" }).click();
  }
  // An admin reset and rejoin must not restore this account's access either.
  expect(await leo.content()).not.toContain("marathon");
  expect(await (await leo.reload())!.text()).not.toContain("marathon");

  const extra = await browser.newContext(opts);
  const sam = await extra.newPage();
  await signup(sam, "Sam", shared);
  await expect(btn(sam, "Leo")).toHaveCount(0);
  await sam.getByText("My name isn’t listed").click();
  await sam.getByLabel("Your name in this group").fill("Sam D");
  await shot(sam, "05-extra", ".who-joins");
  await btn(sam, "Request to join").click();
  await expect(sam.getByText("Waiting for Ada to approve you")).toBeVisible();
  expect(await sam.content()).not.toContain("marathon");
  await audit(sam, info, "pending", 390);
  await shot(sam, "06-waiting", ".join-wait");
  await btn(page, "Refresh").click();
  const request = page.locator(".name-request");
  await expect(request).toContainText("Wants to join as Sam D");
  await expect(request).toContainText("different");
  await expect(page.getByRole("link", { name: /Notifications, .*1 join request/ })).toBeVisible();
  const notices = await ctx.newPage();
  await notices.goto("/notifications");
  await expect(notices.getByText("Weekend crew · 1 join request")).toBeVisible();
  await notices.close();
  await audit(page, info, "approval-queue", 390);
  await shot(page, "07-approve", ".name-request");
  await btn(page, "Approve").click();
  await sam.waitForURL(url, { timeout: 25_000 });
  await expect(request).toHaveCount(0);
  // A different account that never held Maya's place can still answer normally.
  if (list) await sam.getByRole("tab", { name: "All calls" }).click();
  const vote = sam.locator(".call", { hasText: secret });
  await vote.getByRole("button", { name: "Yes", exact: true }).click();
  await expect(vote.getByRole("button", { name: /Yes, your pick/ })).toBeVisible();
  const banner = sam.locator(".roster-banner");
  await expect(banner).toHaveCount(1);
  await expect(banner).toContainText("3 of 4 are in");
  await expect(banner.locator("a")).toHaveCount(0);
  await expect(vote.locator(".question-art")).toHaveAttribute("data-topic", "sport");
  await banner.screenshot({ path: info.outputPath("roster.png") });
  await banner.getByRole("button").click();
  await expect(banner).toHaveCount(0);
  await expect(vote.locator(".breakdown")).toHaveCount(0);
  await shot(sam, "08-vote", ".call:has-text('marathon')");
  await vote.evaluate(el => el.scrollIntoView({ block: "center" }));
  await vote.screenshot({ style: "nextjs-portal { display: none !important; }", path: info.outputPath("waiting.png") });
  await vote.locator(".call-text a").click();
  await sam.waitForURL(/\/reveal\//);
  await expect(sam.getByText("Reveal locked")).toBeVisible();
  await expect(sam.locator(".poll-plot, .outcome")).toHaveCount(0);
  await extra.close();

  const recordVideo = process.env.RECORD_ROUND ? { dir: info.outputPath("round"), size: opts.viewport } : undefined;
  const mctx = await browser.newContext({ ...opts, recordVideo });
  const maya = await mctx.newPage();
  if (recordVideo) await maya.addInitScript(() => {
    window.addEventListener("DOMContentLoaded", () => {
      const style = document.createElement("style");
      style.textContent = "nextjs-portal { display:none !important }";
      document.head.appendChild(style);
    });
  });
  await page.reload();
  await page.getByText(/Personal links \(/).click();
  await details("Maya").locator("summary").click();
  await details("Maya").getByRole("button", { name: "Copy link" }).click();
  const personal = new URL((await page.locator("body").getAttribute("data-test-copy"))!).pathname;
  expect(personal).not.toBe(oldPersonal);
  await signup(maya, "Maya", personal);
  await expect(maya.getByText("Invite for Maya")).toBeVisible();
  await expect(btn(maya, "Join as Maya")).toBeVisible();
  await expect(maya.getByText("My name isn’t listed")).toHaveCount(0);
  expect(await maya.content()).not.toContain("marathon");
  await shot(maya, "09-personal", ".who-joins");
  await maya.goto(shared);
  await expect(btn(maya, "Maya")).toBeVisible();
  if (recordVideo) await maya.waitForTimeout(1500);
  await btn(maya, "Maya").click();
  await maya.waitForURL(url);
  if (list) {
    const total = newYearList(season, new Date()).filter((q) => q.on).length + 1;
    const round = maya.locator("#year-panel");
    await expect(round).toBeVisible();
    await expect(round.locator(".call")).toHaveCount(1);
    await audit(maya, info, "year-round", 390);
    await shot(maya, "11-round", ".year-round");
    if (recordVideo) await maya.evaluate(() => window.scrollTo(0, 0));
    for (let i = 1; i < total; i++) {
      await expect(round.getByText(`Question ${i} of ${total}`)).toBeVisible();
      if (recordVideo) await maya.waitForTimeout(1000);
      await round.getByRole("button", { name: i % 2 ? "Leo" : "Ada", exact: true }).click();
    }
    await expect(round.getByText(`Question ${total} of ${total}`)).toBeVisible();
    await expect(round.locator(".peek-eyes")).toBeVisible();
    if (recordVideo) await maya.waitForTimeout(2050);
  }
  await expect(maya.getByText("It’s about youuu")).toBeVisible();
  const res = await maya.reload();
  expect(await res!.text()).not.toContain("marathon");
  await expect(maya.locator(".private-call button")).toHaveCount(1);
  await audit(maya, info, "private-step", 390);
  await shot(maya, "10-hidden", list ? ".year-round" : ".private-call");
  if (list) {
    await btn(maya, "Finish").click();
    await expect(maya.getByText("All caught up!")).toBeVisible();
    await shot(maya, "12-done", ".year-round");
    if (recordVideo) await maya.waitForTimeout(1300);
    await btn(maya, "See all calls").click();
  }
  await btn(maya, "Hide this call").click();
  await expect(maya.getByText("It’s about youuu")).toHaveCount(0);
  await ctx.close();
  await mctx.close();
  await lctx.close();
});
