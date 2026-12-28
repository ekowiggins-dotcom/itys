import { expect, test } from "@playwright/test";
import { APP_USER_AGENT } from "./app-agent";
import { audit } from "./helpers";

/**
 * A first-time host names the group, makes one call, receives the group link and makes a pick.
 */
test("a newcomer makes a first call, sends it, and picks", async ({ browser }, info) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 800 }, userAgent: APP_USER_AGENT });
  const page = await ctx.newPage();
  await page.goto("/login");
  await page.waitForLoadState("networkidle");
  await page.goto(`/api/test-sign-in?email=${encodeURIComponent(`new-${Date.now()}@example.com`)}&next=/groups`);
  await page.getByLabel("Name").fill("Deniz");
  await page.getByRole("button", { name: "Continue" }).click();

  const groupName = page.getByLabel("Group name");
  const paste = page.getByLabel("Paste invite link");
  await expect(paste).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const top = await groupName.evaluate((el) => el.getBoundingClientRect().top);
  await groupName.fill("Uni crew");
  await expect(paste).toBeVisible();
  expect(await groupName.evaluate((el) => el.getBoundingClientRect().top)).toBeCloseTo(top, 0);
  await page.getByRole("button", { name: "Choose questions" }).click();
  const single = page.getByRole("button", { name: "Make one call of my own instead" });
  await expect(page.getByRole("heading", { name: "Make your first call" }).or(single)).toBeVisible();
  if (await single.isVisible()) await single.click();
  await expect(page.getByRole("heading", { name: "Make your first call" })).toBeVisible();
  await audit(page, info, "first-call", 390);
  await page.getByRole("button", { name: "Will someone cancel on Saturday?" }).click();
  await expect(page.getByLabel("Your call")).toHaveValue("Will someone cancel on Saturday?");
  await page.getByRole("button", { name: "Continue to invites" }).click();
  await expect(page.locator(".group-link .invite")).toHaveText(/\/join\/[A-Za-z0-9_-]{22}$/);
  await page.getByRole("link", { name: "Go to questions" }).click();
  await page.waitForURL(/\/groups\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { name: /Uni crew/ })).toBeVisible();
  await expect(page.getByText(/Only you see your answer/)).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Group sections" }).getByRole("button", { name: "New call" })).toBeVisible();
  await audit(page, info, "first-call-posted", 390);

  // No share sheet in this browser, so the link is shown to copy.
  await page.getByRole("button", { name: "Send to friends" }).click();
  await expect(page.locator(".send-call .invite")).toHaveText(/\/c\/[A-Za-z0-9_-]{22}$/);

  // The hint goes for good once dismissed.
  await page.getByRole("button", { name: "Got it" }).click();
  await expect(page.getByText(/Only you see your answer/)).toHaveCount(0);
  await page.locator(".call").getByRole("button", { name: "Yes" }).click();
  await expect(page.locator(".call").getByRole("button", { name: /Yes, your pick/ })).toBeVisible();
  await page.reload();
  await expect(page.getByText(/Only you see your answer/)).toHaveCount(0);
  // Still alone, so the card stays (without the "just posted" line).
  await page.goto(page.url().split("?")[0]);
  await expect(page.getByText("It’s just you so far")).toBeVisible();
  await ctx.close();
});
