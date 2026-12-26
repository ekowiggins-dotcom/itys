import { test, expect, type Browser } from "@playwright/test";
import { APP_USER_AGENT } from "./app-agent";
import { signIn } from "./helpers";

async function makeGroup(browser: Browser, names: string[]) {
  const options = { userAgent: APP_USER_AGENT, viewport: { width: 390, height: 844 } };
  const host = await browser.newPage(options);
  await signIn(host, "host-" + Date.now() + "@example.com");
  await host.getByLabel("Name", { exact: true }).fill("Ada");
  await host.getByRole("button", { name: "Continue" }).click();
  await host.getByLabel("Group name").fill("Friday friends");
  for (const name of names) {
    await host.getByLabel("Friend’s name").fill(name);
    await host.getByRole("button", { name: "Add", exact: true }).click();
  }
  if (names.length > 3) await expect(host.getByText(/first three friends/)).toBeVisible();
  await host.getByRole("button", { name: "Choose questions" }).click();
  const single = host.getByRole("button", { name: "Make one call of my own instead" });
  await expect(single.or(host.getByRole("heading", { name: "Make your first call" }))).toBeVisible();
  if (await single.isVisible()) await single.click();
  await host.getByRole("button", { name: "Will someone cancel on Saturday?" }).click();
  await host.getByRole("button", { name: "Continue to invites" }).click();
  const invite = (await host.locator(".group-link .invite").innerText()).trim();
  return { host, options, invite };
}

test("a copied WhatsApp invite survives installation, a login reload and a first Apple sign-in without a profile", async ({ browser }) => {
  test.setTimeout(110_000);
  const { host, options, invite } = await makeGroup(browser, ["Maya"]);
  expect(decodeURIComponent((await host.getByRole("link", { name: "WhatsApp" }).getAttribute("href"))!)).toContain(invite);
  const path = new URL(invite).pathname;
  const web = await browser.newPage();
  await web.route("https://apps.apple.com/**", route => route.fulfill({ body: "App Store" }));
  let copied = "";
  await web.exposeFunction("captureCopy", (value: string) => { copied = value; });
  await web.addInitScript(() => Object.defineProperty(navigator, "clipboard", {
    value: { writeText: (value: string) => (window as unknown as { captureCopy: (s: string) => Promise<void> }).captureCopy(value) },
  }));
  await web.goto(path);
  await web.getByRole("button", { name: /Copy invite/ }).click();
  await expect(web).toHaveURL(/apps\.apple\.com/);
  expect(copied).toBe(invite);
  await web.close();

  const older = await browser.newPage(options);
  await older.goto("/login");
  const field = older.getByLabel("Paste invite link");
  await field.fill("https://else.example" + path);
  await expect(older.getByText(/isn’t a Who’ll/)).toBeVisible();
  await field.fill(copied);
  await expect(older.getByText(/Invite ready/)).toBeVisible();
  await older.close();

  const app = await browser.newPage(options);
  // Exercise the Capacitor boundary without granting a browser access to the system clipboard.
  await app.addInitScript(() => {
    if (location.pathname !== "/login") return;
    let listener: (event: {slot: string; path: string}) => void;
    Object.assign(window, {
      CapacitorCustomPlatform: { name: "ios" },
      Capacitor: {
        PluginHeaders: [{ name: "InvitePaste", methods: [{ name: "addListener" }, { name: "removeListener" },
          { name: "place", rtype: "promise" }, { name: "remove", rtype: "promise" }] }],
        nativeCallback: (_: string, method: string, options: object, fn: typeof listener) => {
          if (method === "addListener") listener = fn;
          return "1";
        },
        nativePromise: async (_: string, method: string, options: {slot: string}) => {
          if (method === "place") Object.assign(window, { sendPaste: (path: string) => listener({ slot: options.slot, path }) });
        },
      },
    });
  });
  await app.goto("/login");
  await app.waitForFunction(() => "sendPaste" in window);
  const paste = (value: string) => app.evaluate(p => (window as unknown as { sendPaste: (p: string) => void }).sendPaste(p), value);
  await paste("//other.example");
  await expect(app.getByRole("alert").filter({hasText: /isn’t a Who’ll/})).toBeVisible();
  await paste(path);
  await expect(app.getByText(/Invite ready/)).toBeVisible();
  await app.reload();
  const next = new URL(app.url()).searchParams.get("next");
  expect(next).toBe(path + "?via=paste");
  // The test-only authentication endpoint uses the same destination function as Apple.
  await signIn(app, "maya-" + Date.now() + "@example.com", next!);
  await expect(app.getByRole("heading", { name: "Which name is yours?" })).toBeVisible();
  await expect(app.getByText("Friday friends", { exact: false }).first()).toBeVisible();
  await app.waitForLoadState("networkidle");
  await app.getByRole("button", { name: "Maya", exact: true }).click();
  await app.waitForURL(/\/groups\/[a-f0-9-]+$/, { timeout: 25_000 });
  await expect(app.locator(".my-name")).toContainText("Playing as Maya");
  await app.reload();
  await expect(app.locator(".my-name")).toContainText("Playing as Maya");
  await app.goto("/groups");
  await app.getByRole("button", { name: "Join with invite" }).click();
  await app.getByLabel("Paste invite link").fill(copied);
  await expect(app.locator(".my-name")).toContainText("Playing as Maya");
  await app.close();
  await host.close();
});

test("the fifth person can sign in, choose a name and wait without joining until Pro", async ({ browser }) => {
  test.setTimeout(145_000);
  const { host, options, invite } = await makeGroup(browser, ["Maya", "Sam", "Alex", "Leo"]);
  const path = new URL(invite).pathname;
  for (const name of ["Maya", "Sam", "Alex", "Leo"]) {
    const friend = await browser.newPage(options);
    if (name === "Leo") {
      await friend.goto(path);
      await expect(friend.getByRole("button", { name: "Sign in to join" })).toBeVisible();
    }
    await signIn(friend, name.toLowerCase() + Date.now() + "@example.com", name === "Leo" ? path : path + "?via=paste");
    if (name === "Leo") {
      await friend.getByLabel("Name", { exact: true }).fill(name);
      await friend.getByRole("button", { name: "Continue" }).click();
    }
    const choose = friend.getByRole("button", { name, exact: true });
    await expect(choose).toBeVisible();
    await choose.click();
    if (name !== "Leo") {
      await expect(friend.locator(".my-name")).toContainText("Playing as " + name);
    } else {
      await expect(friend.getByRole("heading", { name: /This group is full. Any current member/ })).toBeVisible();
      await friend.goto(path);
      await expect(friend.getByText(/We’ve let Ada know. You’ll join automatically/)).toBeVisible();
      await host.reload();
      await expect(host.getByRole("heading", { name: "Leo is waiting to join Friday friends." })).toBeVisible();
      await expect(host.getByRole("link", { name: "Unlock group with Who’ll Pro" })).toHaveAttribute("href", "/settings/subscription");
      await friend.getByRole("button", { name: "Leave waiting list" }).click();
      await expect(friend.getByText(/This group is full/)).toHaveCount(0);
      await host.reload();
      await expect(host.getByText(/Leo is waiting/)).toHaveCount(0);
    }
    await friend.close();
  }
  await host.close();
});

test("a friend who already has Pro unlocks the group while the host keeps the admin controls", async ({ browser }) => {
  const { host, options, invite } = await makeGroup(browser, ["Maya", "Sam"]);
  const friend = await browser.newPage(options);
  await signIn(friend, "pro-member@example.com", new URL(invite).pathname);
  await friend.getByRole("button", { name: "Maya", exact: true }).click();
  await friend.waitForURL(/\/groups\/[a-f0-9-]+$/);
  await friend.goto(friend.url() + "/group");
  await host.reload();
  for (const page of [friend, host]) {
    await expect(page.getByText("Who’ll Pro is active for this group.")).toBeVisible();
    await expect(page.getByRole("link", { name: /Unlock group/ })).toHaveCount(0);
  }
  await expect(friend.locator(".group-link")).toHaveCount(0);
  await expect(host.locator(".group-link .invite")).toHaveText(invite);
  await host.goto("/settings/subscription");
  await expect(host.getByText("Already unlocked by another member")).toBeVisible();
  await expect(host.getByText("Friday friends", { exact: true })).toBeVisible();
  await expect(host.getByText("You don’t need a subscription for this group.")).toBeVisible();
  await expect(host.getByText("Pro is on.")).toHaveCount(0);
  await friend.close();
  await host.close();
});

test("complimentary access has no trial, renewal, or payment prompts", async ({ browser }) => {
  const page = await browser.newPage({ userAgent: APP_USER_AGENT, viewport: { width: 320, height: 700 } });
  await signIn(page, "complimentary@example.com", "/settings");
  await expect(page.getByText(/Complimentary Pro unlocks every group/)).toBeVisible();
  await expect(page.getByText(/cancel it first/)).toHaveCount(0);
  await page.getByRole("link", { name: "Your Pro access" }).click();
  await expect(page.getByText("Complimentary Pro is on.")).toBeVisible();
  await expect(page.getByText(/no expiry date or recurring charge/)).toBeVisible();
  await expect(page.locator(".pro-offer")).toHaveCount(0);
  await expect(page.getByText(/You don’t have a personal subscription/)).toHaveCount(0);
  await page.close();
});
