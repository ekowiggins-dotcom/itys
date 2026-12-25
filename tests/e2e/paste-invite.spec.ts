import { test, expect } from "@playwright/test";
import { APP_USER_AGENT } from "./app-agent";
import { signIn } from "./helpers";

test("a copied WhatsApp invite survives installation, a login reload and a first Apple sign-in without a profile", async ({ browser }) => {
  test.setTimeout(110_000);
  const options = { userAgent: APP_USER_AGENT, viewport: { width: 390, height: 844 } };
  const host = await browser.newPage(options);
  await signIn(host, "host-" + Date.now() + "@example.com");
  await host.getByLabel("Name", { exact: true }).fill("Ada");
  await host.getByRole("button", { name: "Continue" }).click();
  await host.getByLabel("Group name").fill("Friday friends");
  await host.getByLabel("Friend’s name").fill("Maya");
  await host.getByRole("button", { name: "Add", exact: true }).click();
  await host.getByRole("button", { name: "Choose questions" }).click();
  const single = host.getByRole("button", { name: "Make one call of my own instead" });
  await expect(single.or(host.getByRole("heading", { name: "Make your first call" }))).toBeVisible();
  if (await single.isVisible()) await single.click();
  await host.getByRole("button", { name: "Will someone cancel on Saturday?" }).click();
  await host.getByRole("button", { name: "Continue to invites" }).click();
  const invite = (await host.locator(".group-link .invite").innerText()).trim();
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
  await app.close();
  await host.close();
});
