import { expect, test } from "@playwright/test";

// The ads' landing page: shows the App Store badge and sends the visitor straight on to the listing.
// The App Store itself is stubbed, so the test stays offline.
const AD_LISTING = "https://apps.apple.com/app/id6831526797?ppid=4d259417-6fd2-45d8-ba8e-1b4c45642a8f";

test.beforeEach(async ({ page }) => {
  await page.route("https://apps.apple.com/**", (route) => route.fulfill({ contentType: "text/html", body: "<h1>App Store</h1>" }));
});

test("/get sends the visitor on to the ads' App Store page", async ({ page }) => {
  await page.goto("/get");
  await expect(page).toHaveURL(AD_LISTING);
});

test("/get?lang=tr is in Turkish, with the badge linking to the App Store", async ({ request }) => {
  // The server-rendered page, as Meta's link check sees it (no script runs, so no redirect).
  const res = await request.get("/get?lang=tr");
  const html = await res.text();
  expect(res.status()).toBe(200);
  expect(html).toContain("Who’ll’u App Store’dan indir");
  expect(html).toContain(`href="${AD_LISTING}"`);
  expect(html).toContain('alt="App Store’dan İndirin"');
});
