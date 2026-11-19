import { test, expect, type Page } from "@playwright/test";
import { authenticate } from "./helpers/auth";

/**
 * SR9 item 7 (SR3's row): at 360 × 800, with the top bar, the page doesn't
 * scroll — the calendar's week list took `min-h-[60vh]` whatever the header,
 * the bar and the view switcher left it. Measured as the document's own
 * overflow, in `en` and `fa`. Only the calendar is asserted: the time map
 * measured 0 here, and the routine form's remainder has another cause (a
 * Radix switch's hidden input escapes the form's scroll box) — both in the
 * SR9 lane report, not fixed.
 */
async function overflowOf(page: Page) {
  await page.evaluate(() => document.fonts.ready);
  return page.evaluate(() => ({
    page: document.documentElement.scrollHeight - document.documentElement.clientHeight,
    inner: Array.from(document.querySelectorAll("main, main *"))
      .filter((el) => {
        const cs = getComputedStyle(el);
        return (cs.overflowY === "auto" || cs.overflowY === "scroll") && el.scrollHeight > el.clientHeight + 1;
      })
      .map((el) => `${el.tagName.toLowerCase()}.${(el.getAttribute("class") ?? "").slice(0, 40)} +${el.scrollHeight - el.clientHeight}`),
  }));
}

for (const lang of ["en", "fa"] as const) {
  async function open(page: Page, path: string) {
    await page.setViewportSize({ width: 360, height: 800 });
    await authenticate(page);
    if (lang === "fa") await page.addInitScript(() => window.localStorage.setItem("tracker.language", "fa"));
    await page.goto(path);
    await expect(page.locator("html")).toHaveAttribute("dir", lang === "fa" ? "rtl" : "ltr");
    await expect(page.getByTestId("app-top-bar")).toBeVisible({ timeout: 15000 });
  }

  test(`the calendar fits 360 × 800 with the top bar in ${lang}: no page scroll`, async ({ page }) => {
    test.setTimeout(75_000);
    await open(page, "/calendar");
    await expect(page.getByRole("main")).toBeVisible();
    const o = await overflowOf(page);
    console.log(`calendar ${lang}:`, JSON.stringify(o));
    await page.screenshot({ path: `.tmp/sr9-calendar-${lang}-360x800.png` });
    expect(o.page, "the page scrolls by this many px").toBeLessThanOrEqual(0);
  });

  // verify SR9: taking the remaining height must not leave a short screen (a
  // phone on its side, 640 × 360) a sliver of a list — the page scrolls instead.
  test(`the calendar's day list keeps a usable height on a 640 × 360 screen in ${lang}`, async ({ page }) => {
    test.setTimeout(75_000);
    await page.setViewportSize({ width: 640, height: 360 });
    await authenticate(page);
    if (lang === "fa") await page.addInitScript(() => window.localStorage.setItem("tracker.language", "fa"));
    await page.goto("/calendar");
    await expect(page.getByRole("main")).toBeVisible({ timeout: 15000 });
    await page.evaluate(() => document.fonts.ready);
    const list = page.locator("main div.overflow-auto.pb-2");
    await expect(list).toBeVisible();
    const height = await list.evaluate((el) => el.clientHeight);
    expect(height, "the day list's height in px").toBeGreaterThanOrEqual(160);
  });
}
