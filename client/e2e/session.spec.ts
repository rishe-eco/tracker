import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { test, expect, type APIRequestContext, type Page } from "@playwright/test";
import { authenticateAs, gqlAs, signUpFreshUser } from "./helpers/freshUser";
import { expectHitAreas } from "./helpers/hitArea";
import { expectReflow } from "./helpers/reflow";

/**
 * The session screens, part 1 (build plan §5 SR6; part 2, SR7, is below): `/session`'s shell and the
 * look-back. Each test signs up its own user and seeds through the API with
 * explicit date keys; the page's day is fixed with `page.clock`, never the
 * real date (the plan's trap). T0 = 2026-12-01, a Tuesday.
 */
const T0 = "2026-12-01";
const AT = (key: string, time = "10:00:00") => new Date(`${key}T${time}`);

const CAPTURE = `mutation($title: String!, $todayKey: String!, $dateKey: String) {
  captureAction(title: $title, todayKey: $todayKey, dateKey: $dateKey) { id }
}`;
const CROSS = `mutation($id: ID!, $todayKey: String!) { setCrossed(id: $id, todayKey: $todayKey, crossed: true) { moved } }`;
const ENSURE = `mutation($k: String!) { ensureRhythm(todayKey: $k) { switchDateKey } }`;

/**
 * The page's clock sits weeks after the real one, so the client would find the
 * seven-day token expired and sign the person out. Re-sign the same user's
 * token, with the e2e API's own secret (playwright.config.ts), to outlast it.
 */
function outlastClock(token: string): string {
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const { userId } = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString());
  const now = Math.floor(Date.now() / 1000);
  const body = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ userId, iat: now, exp: now + 90 * 24 * 3600 })}`;
  return `${body}.${createHmac("sha256", "e2e-secret").update(body).digest("base64url")}`;
}

type Seed = { title: string; day: string; crossed?: boolean };

/** A fresh user whose switch date is `switchKey`, with `items` planned on their days (a crossed one crossed on its own day). */
async function seed(request: APIRequestContext, switchKey: string, items: Seed[]) {
  const { token } = await signUpFreshUser(request);
  await gqlAs(request, token, ENSURE, { k: switchKey });
  for (const it of items) {
    const { captureAction } = await gqlAs(request, token, CAPTURE, { title: it.title, todayKey: it.day, dateKey: it.day });
    if (it.crossed) await gqlAs(request, token, CROSS, { id: captureAction.id, todayKey: it.day });
  }
  return outlastClock(token);
}

async function openSession(page: Page, token: string, key = T0) {
  await authenticateAs(page, token);
  await page.clock.setFixedTime(AT(key));
  await page.goto("/session");
}

const row = (page: Page, title: string) => page.getByTestId("look-back-row").filter({ hasText: title });
const THREE_DAYS: Seed[] = [
  { title: "Call the plumber", day: "2026-11-29", crossed: true },
  { title: "Buy stamps", day: "2026-11-30", crossed: true },
  { title: "Review draft", day: "2026-11-29" },
  { title: "Team call", day: "2026-11-30" },
];

test.beforeEach(() => {
  test.setTimeout(90_000);
});

// J1.6, J1.7, J3.2, J3.3, AC-28, AC-31, AC-32, AC-33, AC-61, W15, W25, W32, W33, AC-73's top-bar half.
for (const width of [360, 1200]) {
  test(`the look-back at ${width} px: no navigation, crossed rows pre-filled, four equal answers, none chosen`, async ({ page, request }) => {
    await page.setViewportSize({ width, height: 1500 });
    const token = await seed(request, "2026-11-28", THREE_DAYS);
    await openSession(page, token);

    await expect(page.getByText("Crossed out", { exact: true })).toBeVisible({ timeout: 15000 });
    // No app navigation and no top bar (AC-73); the way out is "← Today".
    await expect(page.getByTestId("app-top-bar")).toHaveCount(0);
    await expect(page.locator("aside")).toHaveCount(0);
    await expect(page.locator("nav.fixed")).toHaveCount(0);
    const header = page.getByTestId("session-header");
    await expect(header.getByRole("link", { name: "Today" })).toHaveAttribute("href", "/today");
    await expect(header.getByText("Saved as you go")).toBeVisible();
    await expect(header.getByText("Look back", { exact: true })).toHaveAttribute("aria-current", "step");
    await expect(header.getByText("Look ahead", { exact: true })).toBeVisible();
    await expect(header.getByText("When and where", { exact: true })).toBeVisible();

    // Crossed first, pre-filled "happened", one tap to confirm, no number (W33, AC-32).
    await expect(page.getByText("Not crossed", { exact: true })).toBeVisible();
    const plumber = row(page, "Call the plumber");
    await expect(plumber).toContainText("happened");
    await expect(page.getByRole("button", { name: "Confirm these", exact: true })).toBeVisible();
    // Uncrossed rows: four equal answers, none selected (W15).
    const draft = row(page, "Review draft");
    for (const name of ["happened", "partly", "didn't happen", "no longer matters"]) {
      await expect(draft.getByRole("button", { name, exact: true })).toHaveAttribute("aria-pressed", "false");
    }
    // Two by two on a phone, one row on a desktop (W15).
    const boxes = await Promise.all(
      ["happened", "partly", "didn't happen", "no longer matters"].map((n) => draft.getByRole("button", { name: n, exact: true }).boundingBox())
    );
    const rows = new Set(boxes.map((b) => Math.round(b!.y)));
    expect(rows.size).toBe(width === 360 ? 2 : 1);
    // Nothing summed anywhere (§4.9).
    await expect(page.getByText(/\d+ (of|days|items)/)).toHaveCount(0);

    if (width === 360) {
      await expectHitAreas(page, [
        "[data-testid=session-header] a",
        "[data-testid=session-header] button",
        "[data-testid=look-back-row] button",
        "button:has-text('Confirm these')",
        "button:has-text('Skip the rest')",
      ]);
      await expectReflow(page);
    }

    // Confirm these records the crossed group; the rows stay, answered (AC-32).
    await page.getByRole("button", { name: "Confirm these", exact: true }).click();
    await expect(page.getByRole("button", { name: "Confirm these", exact: true })).toHaveCount(0);
    await expect(plumber).toContainText("happened");
  });
}

// J3.4–J3.9, AC-30, AC-33–AC-37, AC-65, AC-66, W16, W18, W34.
test("answers, follow-ups and a changed answer are saved as made and survive a reload (AC-30)", async ({ page, request }) => {
  await page.setViewportSize({ width: 360, height: 1500 });
  const token = await seed(request, "2026-11-28", [
    { title: "Review draft", day: "2026-11-29" },
    { title: "Team call", day: "2026-11-30" },
    { title: "Renew gym card", day: "2026-11-30" },
  ]);
  await openSession(page, token);

  // Partly: Place the rest, chips from today to the day before the pre-filled next date (3 days).
  const draft = row(page, "Review draft");
  await draft.getByRole("button", { name: "partly", exact: true }).click();
  await expect(draft.getByText("Place the rest")).toBeVisible();
  const chips = draft.getByRole("button", { name: /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun) \d+$/ });
  await expect(chips).toHaveText(["Tue 1", "Wed 2", "Thu 3"]);
  await chips.nth(2).click();
  await expect(chips.nth(2)).toHaveAttribute("aria-pressed", "true");
  await expectHitAreas(page, ["[data-testid=look-back-row] button"]);

  // Didn't happen: set aside.
  const call = row(page, "Team call");
  await call.getByRole("button", { name: "didn't happen", exact: true }).click();
  await call.getByRole("button", { name: "Set it aside" }).click();
  await expect(call.getByRole("button", { name: "Set it aside" })).toHaveAttribute("aria-pressed", "true");

  // No longer matters: one dimmed line with change (W16); change opens the answers; happened folds it.
  const gym = row(page, "Renew gym card");
  await gym.getByRole("button", { name: "no longer matters", exact: true }).click();
  await expect(gym.getByRole("button", { name: "change" })).toBeVisible();
  await expect(gym.getByRole("button", { name: "partly", exact: true })).toHaveCount(0);

  // Reload: all of it is there (AC-30).
  await page.reload();
  await expect(row(page, "Review draft")).toContainText("partly", { timeout: 15000 });
  await row(page, "Review draft").getByRole("button").first().click();
  await expect(row(page, "Review draft").getByRole("button", { name: "Thu 3" })).toHaveAttribute("aria-pressed", "true");
  await row(page, "Team call").getByRole("button").first().click();
  await expect(row(page, "Team call").getByRole("button", { name: "Set it aside" })).toHaveAttribute("aria-pressed", "true");
  await row(page, "Renew gym card").getByRole("button", { name: "change" }).click();
  await row(page, "Renew gym card").getByRole("button", { name: "happened", exact: true }).click();
  await expect(row(page, "Renew gym card")).toContainText("happened");
  await expect(row(page, "Renew gym card").getByRole("button", { name: "partly", exact: true })).toHaveCount(0);
});

// J3.9, AC-37, W18, W34.
test("Don't ask about this dims the row for five seconds with an undo, then the row goes", async ({ page, request }) => {
  await page.setViewportSize({ width: 360, height: 1500 });
  const token = await seed(request, "2026-11-28", [
    { title: "Stretch", day: "2026-11-29" },
    { title: "Floss", day: "2026-11-29" },
  ]);
  await openSession(page, token);

  // Under every unanswered row (W34).
  await expect(page.getByRole("button", { name: "Don't ask about this" })).toHaveCount(2);

  await row(page, "Floss").getByRole("button", { name: "Don't ask about this" }).click();
  const toast = page.getByTestId("dont-ask-toast");
  await expect(toast).toContainText("Floss");
  await expect(row(page, "Floss")).toBeVisible(); // still in view, dimmed
  await toast.getByRole("button", { name: "Undo" }).click();
  await expect(toast).toHaveCount(0);
  await expect(row(page, "Floss").getByRole("button", { name: "Don't ask about this" })).toBeEnabled();

  await row(page, "Stretch").getByRole("button", { name: "Don't ask about this" }).click();
  await expect(toast).toBeVisible();
  await expect(toast).toHaveCount(0, { timeout: 9000 });
  await expect(row(page, "Stretch")).toHaveCount(0);
  await expect(row(page, "Floss")).toBeVisible();
});

// J1.8, J3.11, AC-38, AC-39, W17, W21, W25.
test("Skip the rest completes the look-back; the session reopens at Look ahead, and Look back is a link", async ({ page, request }) => {
  await page.setViewportSize({ width: 360, height: 1500 });
  const token = await seed(request, "2026-11-28", [
    { title: "Call the plumber", day: "2026-11-29", crossed: true },
    { title: "Review draft", day: "2026-11-29" },
  ]);
  await openSession(page, token);
  await page.getByRole("button", { name: "Skip the rest", exact: true }).click();

  const header = page.getByTestId("session-header");
  await expect(header.getByText("Look ahead", { exact: true })).toHaveAttribute("aria-current", "step");
  await expect(page.getByTestId("look-ahead")).toBeVisible();

  // Reopening goes to the first step not completed, with no notice (W21).
  await page.reload();
  await expect(header.getByText("Look ahead", { exact: true })).toHaveAttribute("aria-current", "step", { timeout: 15000 });
  await expect(page.getByText(/welcome back/i)).toHaveCount(0);
  await header.getByRole("button", { name: "Look back" }).click();
  await expect(row(page, "Call the plumber")).toContainText("happened"); // recorded when the step completed (AC-32)
  await expect(page.getByRole("button", { name: "Look ahead", exact: true })).toBeVisible(); // the foot, past the look-back
  await expect(page.getByRole("button", { name: "Skip the rest" })).toHaveCount(0);
});

// J1.6: nothing to look back on.
test('a session on the switch day says "Nothing to look back on." with Continue (W19)', async ({ page, request }) => {
  await page.setViewportSize({ width: 360, height: 1500 });
  const token = await seed(request, T0, []);
  await openSession(page, token);
  await expect(page.getByText("Nothing to look back on.")).toBeVisible({ timeout: 15000 });
  await expectHitAreas(page, ["button:has-text('Continue')"]);
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(page.getByTestId("look-ahead")).toBeVisible();
});

// J4.3–J4.7, AC-49, AC-50, AC-61, W20, W35, decisions 1 and 2.
test("a gap: a neutral card with two dates, Not tracked shrinks it to a line with change, Fill in opens the days", async ({ page, request }) => {
  await page.setViewportSize({ width: 360, height: 1500 });
  const token = await seed(request, "2026-11-15", [
    { title: "Old invoice", day: "2026-11-16" },
    { title: "Gym", day: "2026-11-29" },
  ]);
  await openSession(page, token);

  const card = page.getByTestId("gap-card");
  await expect(card).toBeVisible({ timeout: 15000 });
  await expect(card).toContainText("Nov 15 – Nov 27");
  await expect(card).toContainText("Skip these days, or answer them one by one.");
  await expect(card.getByRole("button", { name: "Not tracked" })).toBeVisible();
  await expect(card.getByRole("button", { name: "Fill in" })).toBeVisible();
  await expect(card.getByText(/\d+ (days|items)/)).toHaveCount(0);
  await expect(page.getByText("Old invoice")).toHaveCount(0);
  await expect(row(page, "Gym")).toBeVisible();
  await expectHitAreas(page, ["[data-testid=gap-card] button"]);
  await expectReflow(page);

  await card.getByRole("button", { name: "Not tracked" }).click();
  const line = page.getByTestId("gap-line");
  await expect(line).toContainText("not tracked");
  await page.reload();
  await expect(page.getByTestId("gap-line")).toBeVisible({ timeout: 15000 });
  await expect(page.getByText("Old invoice")).toHaveCount(0);

  // "change" stays reachable (decision 2) and brings the card back.
  await page.getByTestId("gap-line").getByRole("button", { name: "change" }).click();
  await expect(page.getByTestId("gap-card")).toBeVisible();

  await page.getByTestId("gap-card").getByRole("button", { name: "Fill in" }).click();
  await expect(page.getByTestId("gap-card")).toHaveCount(0);
  await expect(page.getByTestId("gap-line")).toHaveCount(0); // decision 1: no way back to Not tracked
  await expect(row(page, "Old invoice")).toBeVisible();
});

// J3.10, J4.11, J5.8, AC-28, AC-29, W21.
test("a session continued on a later day, or in a second tab, is the same session with its answers", async ({ page, request }) => {
  await page.setViewportSize({ width: 360, height: 1500 });
  const token = await seed(request, "2026-11-28", [
    { title: "Review draft", day: "2026-11-29" },
    { title: "Team call", day: "2026-11-30" },
  ]);
  await openSession(page, token);
  await row(page, "Review draft").getByRole("button", { name: "happened", exact: true }).click();
  await expect(row(page, "Review draft")).toContainText("happened");

  // Sixteen days on: the same session, its range and answers kept.
  await page.clock.setFixedTime(AT("2026-12-16"));
  await page.reload();
  await expect(row(page, "Review draft")).toContainText("happened", { timeout: 15000 });
  await expect(row(page, "Team call")).toBeVisible();
  await expect(page.getByTestId("gap-card")).toHaveCount(0); // the range is as it opened

  // A second tab starts and lands on the same open session (AC-29).
  const second = await page.context().newPage();
  await second.setViewportSize({ width: 360, height: 1500 });
  await second.clock.setFixedTime(AT("2026-12-16"));
  await second.goto("/session");
  await expect(row(second, "Review draft")).toContainText("happened", { timeout: 15000 });
  await second.close();
});

// J5.9: a failed save, offline.
test("a failed answer shows Not saved. with Try again on that row; every other row still answers (J5.9)", async ({ page, request }) => {
  await page.setViewportSize({ width: 360, height: 1500 });
  const token = await seed(request, "2026-11-28", [
    { title: "Water the plants", day: "2026-11-29" },
    { title: "Gym", day: "2026-11-29" },
  ]);
  await openSession(page, token);
  await expect(row(page, "Gym")).toBeVisible({ timeout: 15000 });

  let failures = 1;
  await page.route("**/graphql", (route) => {
    if (failures > 0 && (route.request().postData() ?? "").includes("AnswerItem")) {
      failures--;
      return route.abort();
    }
    return route.continue();
  });

  const plants = row(page, "Water the plants");
  await plants.getByRole("button", { name: "partly", exact: true }).click();
  const notSaved = plants.getByText("Not saved.");
  await expect(notSaved).toBeVisible();
  await expect(plants.getByRole("button", { name: "partly", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(plants.getByText("Not saved.").locator("..")).not.toHaveClass(/red/);
  await expectHitAreas(page, ["[data-testid=look-back-row] button", "button:has-text('Try again')"]);

  // Every other row still answers, with no line of its own.
  await row(page, "Gym").getByRole("button", { name: "happened", exact: true }).click();
  await expect(row(page, "Gym")).toContainText("happened");
  await expect(row(page, "Gym").getByText("Not saved.")).toHaveCount(0);

  await plants.getByRole("button", { name: "Try again" }).click();
  await expect(plants.getByText("Not saved.")).toHaveCount(0);
  await page.reload();
  await expect(row(page, "Water the plants")).toContainText("partly", { timeout: 15000 });
});

test("a failed step save keeps the step; a failed load shows one line with Try again and the header (J5.9, W28)", async ({ page, request }) => {
  await page.setViewportSize({ width: 360, height: 1500 });
  const token = await seed(request, "2026-11-28", [{ title: "Review draft", day: "2026-11-29" }]);
  await authenticateAs(page, token);
  await page.clock.setFixedTime(AT(T0));

  let loadFailures = 1;
  let completeFailures = 1;
  await page.route("**/graphql", (route) => {
    const body = route.request().postData() ?? "";
    if (loadFailures > 0 && body.includes("StartSession")) {
      loadFailures--;
      return route.abort();
    }
    if (completeFailures > 0 && body.includes("CompleteLookBack")) {
      completeFailures--;
      return route.abort();
    }
    return route.continue();
  });
  await page.goto("/session");
  await expect(page.getByText("The session didn't load.")).toBeVisible({ timeout: 15000 });
  await expect(page.getByTestId("session-header").getByRole("link", { name: "Today" })).toBeVisible();
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(row(page, "Review draft")).toBeVisible();

  await page.getByRole("button", { name: "Skip the rest", exact: true }).click();
  await expect(page.getByText("Not saved.")).toBeVisible();
  await expect(row(page, "Review draft")).toBeVisible(); // still the look-back
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByTestId("look-ahead")).toBeVisible();
});

// AC-73: N still opens capture where there is no top bar.
test("N opens capture on /session with no top bar drawn", async ({ page, request }) => {
  await page.setViewportSize({ width: 1200, height: 900 });
  const token = await seed(request, "2026-11-28", [{ title: "Review draft", day: "2026-11-29" }]);
  await openSession(page, token);
  await expect(row(page, "Review draft")).toBeVisible({ timeout: 15000 });
  await expect(page.getByTestId("app-top-bar")).toHaveCount(0);
  await page.keyboard.press("KeyN");
  await expect(page.getByRole("dialog", { name: /New action/ })).toBeVisible();
  await page.keyboard.press("Escape");
});

// J5.11, AC-60, AC-64: Persian, right to left.
test("in Persian the session reads right to left, with the spec's terms and «بقیه رو رد کن»", async ({ page, request }) => {
  await page.setViewportSize({ width: 360, height: 1500 });
  const token = await seed(request, "2026-11-28", [
    { title: "Call the plumber", day: "2026-11-29", crossed: true },
    { title: "Review draft", day: "2026-11-29" },
  ]);
  await authenticateAs(page, token);
  await page.addInitScript(() => window.localStorage.setItem("tracker.language", "fa"));
  await page.clock.setFixedTime(AT(T0));
  await page.goto("/session");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  const draft = row(page, "Review draft");
  await expect(draft.getByRole("button", { name: "انجام شد", exact: true })).toBeVisible({ timeout: 15000 });
  await expect(draft.getByRole("button", { name: "نصفه انجام شد", exact: true })).toBeVisible();
  await expect(draft.getByRole("button", { name: "انجام نشد", exact: true })).toBeVisible();
  await expect(draft.getByRole("button", { name: "دیگه مهم نیست", exact: true })).toBeVisible();
  await expect(draft.getByRole("button", { name: "نپرس" })).toBeVisible();
  await expect(page.getByRole("button", { name: "بقیه رو رد کن" })).toBeVisible();
  await expect(page.getByText("Saved as you go")).toHaveCount(0);
  await expectReflow(page);
  await expectHitAreas(page, ["[data-testid=session-header] a", "[data-testid=look-back-row] button", "button:has-text('بقیه رو رد کن')"]);
});

// ════════════════════════════════════════════════════════════════════════════
// Part 2 (build plan §5 SR7): the look-ahead, when and where, the calendar file,
// Finish, capture onto a day, and the failures of every save in them.
// ════════════════════════════════════════════════════════════════════════════

const ADD_TIMED = `mutation($title: String!, $tbd: String, $est: Int, $time: String) {
  addAction(title: $title, tbd: $tbd, priority: P, estimatedTimeMinutes: $est, startTimeOfDay: $time) { id }
}`;
const CAPTURE_UNDATED = `mutation($title: String!, $todayKey: String!) { captureAction(title: $title, todayKey: $todayKey, noDate: true) { id } }`;
const START = `mutation($k: String!) { startSession(todayKey: $k) { id } }`;
const SET_NEXT = `mutation($id: ID!, $k: String!, $d: String!) { setNextDate(sessionId: $id, todayKey: $k, dateKey: $d) }`;
const SET_WW = `mutation($id: ID!, $w: String, $p: String) { setWhenWhere(sessionId: $id, whenTime: $w, place: $p) }`;
const CREATE_TAG = `mutation($n: String!, $c: String!) { createTag(name: $n, color: $c) { id } }`;
const CREATE_THEME = `mutation($i: TimeThemeInput!) { createTimeTheme(input: $i) { id } }`;

const dayEl = (page: Page, key: string) => page.locator(`[data-testid=look-ahead-day][data-date="${key}"]`);
const laRow = (page: Page, title: string) => page.getByTestId("look-ahead-row").filter({ hasText: title });
/** The row's More menu (feedback item 1). */
const menuOf = (page: Page, title: string) => page.getByRole("button", { name: `More for ${title}`, exact: true });
/** More → Date and time: the panel under the row with Move to, Later…, No date yet and Time. */
async function panelOf(page: Page, title: string) {
  await menuOf(page, title).click();
  await page.getByRole("menuitem", { name: "Date and time" }).click();
}
const nextChips = (page: Page) => page.getByRole("group", { name: "Next session", exact: true });

/** One route for the page; `fail(op)` makes the next call of that operation fail as a dropped connection does. */
async function failer(page: Page) {
  const left = new Map<string, number>();
  await page.route("**/graphql", (route) => {
    const body = route.request().postData() ?? "";
    for (const [op, n] of left) {
      if (n > 0 && body.includes(op)) {
        left.set(op, n - 1);
        return route.abort();
      }
    }
    return route.continue();
  });
  return (op: string, times = 1) => left.set(op, times);
}

/** From a fresh session on the switch day to the look-ahead: nothing to look back on, then Continue. */
async function toLookAhead(page: Page, token: string) {
  await openSession(page, token);
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(page.getByTestId("look-ahead")).toBeVisible({ timeout: 15000 });
}

// J1.8–J1.12, AC-40, AC-46, AC-47, AC-51, AC-52, AC-61, AC-73, W22, W23, W37, W38.
for (const width of [360, 1200]) {
  test(`the first session's look-ahead and When and where at ${width} px: the chips, "From before", the days, the calendar file, Finish`, async ({ page, request }) => {
    test.setTimeout(150_000);
    await page.setViewportSize({ width, height: 1600 });
    const token = await seed(request, T0, [
      { title: "Sort tax papers", day: "2026-11-20" },
      { title: "Email Sam", day: "2026-11-21" },
      { title: "Gym", day: T0 },
      { title: "Draft proposal", day: "2026-12-03" },
    ]);
    await toLookAhead(page, token);
    const header = page.getByTestId("session-header");
    await expect(header.getByText("Look ahead", { exact: true })).toHaveAttribute("aria-current", "step");
    await expect(page.getByTestId("app-top-bar")).toHaveCount(0);

    // J1.8: six chips, today+2 to today+7, the pre-fill (today+3) selected.
    const chips = nextChips(page).getByRole("button");
    await expect(chips).toHaveText(["Thu 3", "Fri 4", "Sat 5", "Sun 6", "Mon 7", "Tue 8"]);
    await expect(nextChips(page).getByRole("button", { name: "Fri 4" })).toHaveAttribute("aria-pressed", "true");

    // J1.9: "From before" under the next date, no count; one "Let them all go".
    const before = page.getByTestId("block-fromBefore");
    await expect(before).toContainText("Sort tax papers");
    await expect(before).toContainText("Email Sam");
    await expect(before.getByRole("button", { name: "Let them all go" })).toBeVisible();
    await expect(page.getByText(/\d+ (of|days|items)/)).toHaveCount(0);
    // One column of days from today to the day before the next date (W23), today marked.
    await expect(page.getByTestId("look-ahead-day")).toHaveCount(3);
    await expect(page.getByTestId("look-ahead-day").first()).toContainText("Tuesday, Dec 1 · today");
    await expect(dayEl(page, T0)).toContainText("Gym");
    await expect(dayEl(page, "2026-12-03")).toContainText("Draft proposal");
    await expect(dayEl(page, "2026-12-02")).toContainText("Nothing planned.");

    if (width === 360) {
      await expectHitAreas(page, ["[data-testid=look-ahead] button", "[data-testid=session-header] button"]);
      await expectReflow(page);
    }

    // J1.10: keep one on Wednesday; the other is left untouched.
    await before.getByRole("button", { name: "Keep on…" }).first().click();
    await before.getByRole("button", { name: "Wed 2" }).click();
    await expect(dayEl(page, "2026-12-02")).toContainText("Sort tax papers");
    await expect(before).not.toContainText("Sort tax papers");
    await expect(before).toContainText("Email Sam");

    // J1.11: Continue, then When and where.
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await expect(page.getByTestId("when-where")).toBeVisible();
    await expect(header.getByText("When and where", { exact: true })).toHaveAttribute("aria-current", "step");
    await expect(page.getByText("When and where will you sit down for it?")).toBeVisible();
    await expect(page.getByText("Friday, Dec 4", { exact: true })).toBeVisible();
    await page.getByLabel("When", { exact: true }).fill("19:00");
    await page.getByLabel("Where", { exact: true }).fill("kitchen table");
    if (width === 360) {
      await expectHitAreas(page, ["[data-testid=when-where] button"]);
      await expectReflow(page);
    }

    // The file: one event, 19:00 for 30 minutes, the place, no item data (AC-47).
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Add to my calendar" }).click(),
    ]);
    expect(download.suggestedFilename()).toBe("tracker-session.ics");
    const ics = readFileSync((await download.path())!, "utf8");
    expect(ics.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(1);
    expect(ics).toContain("\r\nDTSTART:20261204T190000\r\n");
    expect(ics).toContain("\r\nDURATION:PT30M\r\n");
    expect(ics).toContain("\r\nLOCATION:kitchen table\r\n");
    expect(ics).toContain("\r\nSUMMARY:Tracker session\r\n");
    expect(ics).toMatch(/\r\nDTSTAMP:\d{8}T\d{6}Z\r\n/);
    expect(ics).toMatch(/\r\nUID:[0-9a-f-]{16,}\r\n/);
    expect(ics).not.toMatch(/TZID|DTSTART[^\r]*Z\r\n/);
    for (const item of ["Sort tax papers", "Email Sam", "Gym", "Draft proposal"]) expect(ics).not.toContain(item);
    await expect(page.getByTestId("session-toast")).toContainText("Calendar file downloaded.");

    // J1.11, J1.12: Finish returns to Today, which names the next session.
    await page.getByRole("button", { name: "Finish", exact: true }).click();
    await expect(page).toHaveURL(/\/today$/, { timeout: 15000 });
    await expect(page.getByTestId("session-line")).toContainText("Next session", { timeout: 15000 });
    await expect(page.getByTestId("session-line")).toContainText("Dec 4");
  });
}

// J3.12–J3.14, AC-41, AC-42, AC-43, AC-44, AC-45, AC-74, W24, W27, W36.
test("the days: bands, overlaps, order, move, time, remove with undo, No date yet, and the next date moved later and earlier", async ({ page, request }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 360, height: 1800 });
  const token = await seed(request, T0, []);
  const add = (title: string, day: string, extra: { est?: number; time?: string } = {}) =>
    gqlAs(request, token, ADD_TIMED, { title, tbd: day, est: extra.est ?? null, time: extra.time ?? null });
  await add("Gym", T0, { est: 60, time: "10:00" });
  await add("Call Mum", T0, { est: 60, time: "10:30" });
  await add("Stretch", T0);
  await add("Read", T0);
  await add("Water plants", "2026-12-02");
  await add("Standup", "2026-12-02", { time: "10:00" });
  await add("Draft proposal", "2026-12-03");
  await add("Pick up parcel", "2026-12-06");
  await gqlAs(request, token, CAPTURE_UNDATED, { title: "Fix bike", todayKey: T0 });
  const { createTag } = await gqlAs(request, token, CREATE_TAG, { n: "deep", c: "teal" });
  await gqlAs(request, token, CREATE_THEME, {
    i: { title: "Deep work", startTimeOfDay: "09:00", endTimeOfDay: "12:00", customRepeatDates: ["2026-12-02"], tagIds: [createTag.id] },
  });
  await toLookAhead(page, token);

  // AC-42: Today's order, a Time Theme band where a day has one and the row falls in it.
  await expect(dayEl(page, T0).getByTestId("look-ahead-row")).toContainText(["Gym", "Call Mum", "Stretch", "Read"]);
  await expect(dayEl(page, "2026-12-02").getByTestId("day-themes")).toContainText("Deep work");
  await expect(laRow(page, "Standup")).toHaveClass(/teal/);
  await expect(laRow(page, "Water plants")).not.toHaveClass(/teal/);
  // AC-45: the two overlapping rows are marked, amber, and nothing asks for anything.
  await expect(dayEl(page, T0).getByTestId("overlap-mark")).toHaveCount(2);
  await expect(dayEl(page, T0).getByTestId("overlap-mark").first()).toHaveClass(/amber/);
  await expect(page.getByRole("button", { name: "Continue", exact: true })).toBeEnabled();
  // Rows have no cross-out control (W23).
  await expect(page.getByRole("button", { name: /^Cross out/ })).toHaveCount(0);

  // AC-74: Move down orders within the day's own group, and it is kept.
  await expectHitAreas(page, ["[data-row-actions] > button"]);
  await menuOf(page, "Stretch").click();
  await expectReflow(page);
  await page.getByRole("menuitem", { name: "Move down" }).click();
  await expect(dayEl(page, T0).getByTestId("look-ahead-row")).toContainText(["Gym", "Call Mum", "Read", "Stretch"]);
  await page.reload();
  await expect(dayEl(page, T0).getByTestId("look-ahead-row")).toContainText(["Gym", "Call Mum", "Read", "Stretch"], { timeout: 15000 });

  // AC-43: move to another shown day; the row leaves its day for the other.
  await panelOf(page, "Stretch");
  await expectHitAreas(page, ["[data-testid=look-ahead-row-panel] button"]);
  await laRow(page, "Stretch").getByRole("button", { name: "Wed 2", exact: true }).click();
  await expect(dayEl(page, "2026-12-02")).toContainText("Stretch");
  await expect(dayEl(page, T0)).not.toContainText("Stretch");

  // A time: the row is timed and sorts among the timed rows of its day.
  await panelOf(page, "Water plants");
  await laRow(page, "Water plants").getByLabel("Time for Water plants").fill("09:15");
  // Enter commits (Tab in a time field moves between its hours and minutes); leaving the field does too.
  await laRow(page, "Water plants").getByLabel("Time for Water plants").press("Enter");
  await expect(dayEl(page, "2026-12-02").getByTestId("look-ahead-row")).toContainText(["Water plants", "Standup", "Stretch"]);
  await expect(laRow(page, "Water plants")).toContainText("09:15");

  // Remove, with an undo for a few seconds.
  await menuOf(page, "Draft proposal").click();
  await page.getByRole("menuitem", { name: "Remove", exact: true }).click();
  await expect(laRow(page, "Draft proposal")).toHaveCount(0);
  const toast = page.getByTestId("session-toast");
  await expect(toast).toContainText('Removed "Draft proposal".');
  await toast.getByRole("button", { name: "Undo" }).click();
  await expect(laRow(page, "Draft proposal")).toBeVisible();
  await expect(dayEl(page, "2026-12-03")).toContainText("Draft proposal");

  // W24: "Later…" takes a date past the shown days; the row leaves them.
  await panelOf(page, "Read");
  await laRow(page, "Read").getByRole("button", { name: "Later…" }).click();
  const later = laRow(page, "Read").getByLabel("Date");
  await later.fill("2026-12-20");
  // SR9 item 9: the change alone sends nothing, and an ArrowUp (one more change) sends nothing; Enter does.
  await later.press("ArrowUp");
  await page.waitForTimeout(600);
  await expect(laRow(page, "Read")).toBeVisible();
  // (ArrowUp stepped a segment to some other day; a full later day typed again is what Enter sends.)
  await later.fill("2026-12-20");
  await later.press("Enter");
  await expect(laRow(page, "Read")).toHaveCount(0);

  // AC-44: "No date yet" is a closed fold with no count; "Place on…" puts one on a shown day.
  const fold = page.getByRole("button", { name: "No date yet", exact: true });
  await expect(fold).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByText("Fix bike")).toHaveCount(0);
  await fold.click();
  await expect(page.getByTestId("no-date-yet")).toContainText("Fix bike");
  await expect(page.getByTestId("no-date-yet").getByText(/\d/)).toHaveCount(0);
  await page.getByTestId("place-row").filter({ hasText: "Fix bike" }).getByRole("button", { name: "Place on…" }).click();
  await page.getByTestId("place-row").filter({ hasText: "Fix bike" }).getByRole("button", { name: "Tue 1", exact: true }).click();
  await expect(dayEl(page, T0)).toContainText("Fix bike");
  await expect(page.getByRole("button", { name: "No date yet", exact: true })).toHaveCount(0); // nothing undated: no fold

  // A day to "No date yet": the row leaves the days and the fold comes back.
  await panelOf(page, "Fix bike");
  await laRow(page, "Fix bike").getByRole("button", { name: "No date yet", exact: true }).click();
  await expect(laRow(page, "Fix bike")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "No date yet", exact: true })).toBeVisible();

  // J3.12, AC-41, W36: later adds days; earlier hides them silently, and what was planned there keeps its date.
  await nextChips(page).getByRole("button", { name: "Tue 8" }).click();
  await expect(page.getByTestId("look-ahead-day")).toHaveCount(7);
  await expect(dayEl(page, "2026-12-06")).toContainText("Pick up parcel");
  await nextChips(page).getByRole("button", { name: "Thu 3" }).click();
  await expect(page.getByTestId("look-ahead-day")).toHaveCount(2);
  await expect(page.getByText("Draft proposal")).toHaveCount(0);
  await nextChips(page).getByRole("button", { name: "Fri 4" }).click();
  await expect(page.getByTestId("look-ahead-day")).toHaveCount(3);
  await expect(dayEl(page, "2026-12-03")).toContainText("Draft proposal");
});

// J3.13a, AC-73, AC-71, W23: capture onto a shown day, and N.
test("capture onto a day: '+ Add to <day>' fixes the day, N opens the usual sheet, and both appear at once", async ({ page, request }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1200, height: 1100 });
  const token = await seed(request, T0, []);
  await toLookAhead(page, token);

  await dayEl(page, "2026-12-02").getByRole("button", { name: "Add to Wednesday" }).click();
  const sheet = page.getByRole("dialog", { name: /New action/ });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByTestId("capture-fixed-day")).toContainText("Wednesday, Dec 2");
  await expect(sheet.getByRole("button", { name: "Tomorrow" })).toHaveCount(0);
  await sheet.getByLabel("Title").fill("Buy stamps");
  await sheet.getByRole("button", { name: "Add", exact: true }).click();
  await expect(sheet).toHaveCount(0);
  await expect(dayEl(page, "2026-12-02")).toContainText("Buy stamps", { timeout: 10000 });
  await expect(page.getByTestId("session-toast")).toContainText("Added to Wednesday");

  // N, with the top bar not drawn: the usual sheet, and a capture on a shown day lands on it.
  await expect(page.getByTestId("app-top-bar")).toHaveCount(0);
  await page.locator("body").click({ position: { x: 5, y: 5 } });
  await page.keyboard.press("KeyN");
  const usual = page.getByRole("dialog", { name: /New action/ });
  await expect(usual).toBeVisible();
  await expect(usual.getByRole("button", { name: "Tomorrow" })).toBeVisible();
  await usual.getByLabel("Title").fill("Buy envelopes");
  await usual.getByRole("button", { name: "Tomorrow" }).click();
  await usual.getByRole("button", { name: "Add", exact: true }).click();
  await expect(dayEl(page, "2026-12-02")).toContainText("Buy envelopes", { timeout: 10000 });
  // One for no day shows in the "No date yet" fold.
  await page.keyboard.press("KeyN");
  await page.getByRole("dialog", { name: /New action/ }).getByLabel("Title").fill("Someday thing");
  await page.getByRole("dialog", { name: /New action/ }).getByRole("button", { name: "No date yet" }).click();
  await page.getByRole("dialog", { name: /New action/ }).getByRole("button", { name: "Add", exact: true }).click();
  // Until the sheet closes, its own "No date yet" chip is the only button of that name (verify SR7).
  await expect(page.getByRole("dialog", { name: /New action/ })).toHaveCount(0);
  await page.getByRole("button", { name: "No date yet", exact: true }).click();
  await expect(page.getByTestId("no-date-yet")).toContainText("Someday thing", { timeout: 10000 });
});

// J5.9a, J5.9b, AC-69, AC-70, W28, W29: the failures of the head and of a row.
test("a failed gathering shows one line with Try again; a failed next date, move, order and 'Let them all go' each say Not saved. where they failed", async ({ page, request }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 360, height: 1800 });
  const token = await seed(request, T0, [
    { title: "Sort tax papers", day: "2026-11-20" },
    { title: "Stretch", day: T0 },
    { title: "Read", day: T0 },
  ]);
  const fail = await failer(page);
  fail("RunActionGathering");
  await openSession(page, token);
  await page.getByRole("button", { name: "Continue", exact: true }).click();

  // J5.9b: the days give way to one line; the head and "From before" are still there; no red.
  const line = page.getByTestId("look-ahead-days-error");
  await expect(line).toContainText("These days didn't load.", { timeout: 15000 });
  await expect(nextChips(page).getByRole("button")).toHaveCount(6);
  await expect(page.getByTestId("block-fromBefore")).toBeVisible();
  await expectHitAreas(page, ["[data-testid=look-ahead-days-error] button"]);
  await line.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByTestId("look-ahead-day")).toHaveCount(3);

  // The next date: Not saved. under the chips, the pick kept, Try again saves it.
  fail("SetNextDate");
  await nextChips(page).getByRole("button", { name: "Sun 6" }).click();
  await expect(page.getByText("Not saved.")).toBeVisible();
  await expect(nextChips(page).getByRole("button", { name: "Sun 6" })).toHaveAttribute("aria-pressed", "true");
  await expectHitAreas(page, ["button:has-text('Try again')"]);
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByTestId("look-ahead-day")).toHaveCount(5);
  await expect(page.getByText("Not saved.")).toHaveCount(0);

  // A move: the row stays where it is with its own line; the others still work.
  fail("PlanItem");
  await panelOf(page, "Stretch");
  await laRow(page, "Stretch").getByRole("button", { name: "Wed 2", exact: true }).click();
  await expect(laRow(page, "Stretch").getByText("Not saved.")).toBeVisible();
  await expect(laRow(page, "Stretch").getByRole("button", { name: "Wed 2", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(dayEl(page, T0)).toContainText("Stretch");
  await panelOf(page, "Read");
  await expect(laRow(page, "Read").getByTestId("look-ahead-row-panel")).toBeVisible();
  await laRow(page, "Stretch").getByRole("button", { name: "Try again" }).click();
  await expect(dayEl(page, "2026-12-02")).toContainText("Stretch");

  // "Let them all go": the block keeps itself, with a line; Try again collapses it.
  fail("LetAllGo");
  await page.getByTestId("block-fromBefore").getByRole("button", { name: "Let them all go" }).click();
  await expect(page.getByTestId("block-fromBefore").getByText("Not saved.")).toBeVisible();
  await page.getByTestId("block-fromBefore").getByRole("button", { name: "Try again" }).click();
  await expect(page.getByTestId("block-gone-fromBefore")).toBeVisible();
  await expect(page.getByTestId("session-toast")).toContainText("Let them go.");
  await page.getByTestId("session-toast").getByRole("button", { name: "Undo" }).click();
  await expect(page.getByTestId("block-fromBefore")).toContainText("Sort tax papers");
});

// J5.9a: a failed order on a day. Its own test, so the two rows are the day's only ones.
test("a failed Move down puts the row back with Not saved.; Try again sends it", async ({ page, request }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 360, height: 1400 });
  const token = await seed(request, T0, [
    { title: "Stretch", day: T0 },
    { title: "Read", day: T0 },
  ]);
  const fail = await failer(page);
  await toLookAhead(page, token);
  await expect(dayEl(page, T0).getByTestId("look-ahead-row")).toContainText(["Stretch", "Read"]);
  fail("OrderDay");
  await menuOf(page, "Stretch").click();
  await page.getByRole("menuitem", { name: "Move down" }).click();
  await expect(dayEl(page, T0).getByText("Not saved.")).toBeVisible();
  await expect(dayEl(page, T0).getByTestId("look-ahead-row")).toContainText(["Stretch", "Read"]);
  await dayEl(page, T0).getByRole("button", { name: "Try again" }).click();
  await expect(dayEl(page, T0).getByText("Not saved.")).toHaveCount(0);
  await expect(dayEl(page, T0).getByTestId("look-ahead-row")).toContainText(["Read", "Stretch"]);
  await page.reload();
  await expect(dayEl(page, T0).getByTestId("look-ahead-row")).toContainText(["Read", "Stretch"], { timeout: 15000 });
});

// J5.9a, J5.9c: a failed capture onto a day, a failed Continue and a failed Finish keep the step.
test("a failed capture keeps its text in the sheet; a failed Continue and a failed Finish keep their step with Not saved. (J5.9a, J5.9c)", async ({ page, request }) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 360, height: 1400 });
  const token = await seed(request, T0, []);
  const fail = await failer(page);
  await toLookAhead(page, token);

  fail("CaptureAction");
  await dayEl(page, T0).getByRole("button", { name: "Add to Tuesday" }).click();
  const sheet = page.getByRole("dialog", { name: /New action/ });
  await sheet.getByLabel("Title").fill("Call Sara");
  await sheet.getByRole("button", { name: "Add", exact: true }).click();
  await expect(sheet.getByText("Not saved.")).toBeVisible();
  await expect(sheet.getByLabel("Title")).toHaveValue("Call Sara");
  await sheet.getByRole("button", { name: "Try again" }).click();
  await expect(sheet).toHaveCount(0);
  await expect(dayEl(page, T0)).toContainText("Call Sara", { timeout: 10000 });

  // Continue fails: the look-ahead stays.
  fail("CompleteLookAhead");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(page.getByText("Not saved.")).toBeVisible();
  await expect(page.getByTestId("look-ahead")).toBeVisible();
  await expect(page.getByTestId("when-where")).toHaveCount(0);
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByTestId("when-where")).toBeVisible();

  // Finish fails: When and where stays, with what was typed.
  await page.getByLabel("Where", { exact: true }).fill("library");
  fail("FinishSession");
  await page.getByRole("button", { name: "Finish", exact: true }).click();
  await expect(page.getByText("Not saved.")).toBeVisible();
  await expect(page.getByLabel("Where", { exact: true })).toHaveValue("library");
  await expectHitAreas(page, ["button:has-text('Try again')", "button:has-text('Finish')"]);
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page).toHaveURL(/\/today$/, { timeout: 15000 });
});

// J5.10, AC-72: an operation the server no longer has, answered as a validation error.
test("a validation error on Finish shows 'Tracker was updated. Reload', keeps the step, and writes nothing", async ({ page, request }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 360, height: 1400 });
  const token = await seed(request, T0, []);
  await toLookAhead(page, token);
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(page.getByTestId("when-where")).toBeVisible();

  await page.route("**/graphql", (route) => {
    if ((route.request().postData() ?? "").includes("FinishSession")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        // The page and the API are on two origins: a fulfilled answer needs the header the API would have set.
        headers: { "access-control-allow-origin": "*" },
        body: JSON.stringify({
          errors: [{ message: 'Cannot query field "finishSession" on type "Mutation".', extensions: { code: "GRAPHQL_VALIDATION_FAILED" } }],
        }),
      });
    }
    return route.continue();
  });
  await page.getByRole("button", { name: "Finish", exact: true }).click();
  const notice = page.getByTestId("stale-build-notice");
  await expect(notice).toContainText("Tracker was updated.");
  await expect(notice.getByRole("button", { name: "Reload" })).toBeVisible();
  await expect(page.getByTestId("when-where")).toBeVisible();

  // Nothing was written: after a reload the session is still open at When and where, and Finish works.
  await page.unroute("**/graphql");
  await notice.getByRole("button", { name: "Reload" }).click();
  await expect(page.getByTestId("when-where")).toBeVisible({ timeout: 15000 });
  await page.getByRole("button", { name: "Finish", exact: true }).click();
  await expect(page).toHaveURL(/\/today$/, { timeout: 15000 });
});

// J5.4, J5.5, AC-40, AC-46: the limits, in the screen and in a crafted request.
test("the next date offers only today+2 to today+7 and the place stops at 80; crafted requests past either are refused", async ({ page, request }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 360, height: 1400 });
  const token = await seed(request, T0, []);
  await toLookAhead(page, token);
  const names = await nextChips(page).getByRole("button").allTextContents();
  expect(names).not.toContain("Wed 2"); // today+1
  expect(names).not.toContain("Thu 10"); // today+9
  expect(names).toHaveLength(6);

  const { startSession } = await gqlAs(request, token, START, { k: T0 });
  await expect(gqlAs(request, token, SET_NEXT, { id: startSession.id, k: T0, d: "2026-12-10" })).rejects.toThrow();
  await expect(gqlAs(request, token, SET_NEXT, { id: startSession.id, k: T0, d: "2026-12-02" })).rejects.toThrow();

  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(page.getByTestId("when-where")).toBeVisible();
  await page.getByLabel("Where", { exact: true }).fill("x".repeat(120));
  await expect(page.getByLabel("Where", { exact: true })).toHaveValue("x".repeat(80));
  await expect(page.getByText("That's as long as a place can be.")).toBeVisible();
  await expect(gqlAs(request, token, SET_WW, { id: startSession.id, w: null, p: "x".repeat(81) })).rejects.toThrow();
});

// J5.11, AC-59, AC-60, AC-64, AC-47: Persian, right to left, and a Persian place folded by octets.
test("in Persian the look-ahead and When and where read right to left with the spec's terms, and the calendar file folds a Persian place by octets", async ({ page, request }) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 360, height: 1600 });
  const token = await seed(request, T0, [
    { title: "Old thing", day: "2026-11-20" },
    { title: "Gym", day: T0 },
  ]);
  await authenticateAs(page, token);
  await page.addInitScript(() => window.localStorage.setItem("tracker.language", "fa"));
  await page.clock.setFixedTime(AT(T0));
  await page.goto("/session");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await page.getByRole("button", { name: "ادامه", exact: true }).click();
  await expect(page.getByTestId("look-ahead")).toBeVisible({ timeout: 15000 });
  const header = page.getByTestId("session-header");
  await expect(header.getByText("نگاه به جلو", { exact: true })).toHaveAttribute("aria-current", "step");
  await expect(page.getByTestId("block-fromBefore")).toContainText("از قبل");
  await expect(page.getByTestId("block-fromBefore").getByRole("button", { name: "همه رو ولشون کن" })).toBeVisible();
  await expect(page.getByTestId("block-fromBefore").getByRole("button", { name: "نگهش دار روی…" })).toBeVisible();
  await expect(page.getByRole("group", { name: "نشست بعدی" }).getByRole("button")).toHaveCount(6);
  await expect(page.getByRole("button", { name: "اضافه کردن به" }).first()).toBeVisible();
  await expect(page.getByText("Saved as you go")).toHaveCount(0);
  await expect(page.getByTestId("look-ahead-day").first()).toContainText("امروز");
  await expectHitAreas(page, ["[data-testid=look-ahead] button"]);
  await expectReflow(page);

  await page.getByRole("button", { name: "ادامه", exact: true }).click();
  await expect(page.getByText("کی و کجا می‌شینی سراغش؟")).toBeVisible();
  const place = "کتابخانهٔ مرکزی، طبقهٔ دوم، کنار پنجره، میز بزرگ پشت قفسه‌های کتاب";
  await page.getByLabel("کجا", { exact: true }).fill(place);
  await page.getByLabel("کی", { exact: true }).fill("19:00");
  await expectReflow(page);
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "به تقویمم اضافه کن" }).click(),
  ]);
  const ics = readFileSync((await download.path())!, "utf8");
  // Folded by octets: no physical line over 75 bytes, and the folds undo to the whole place.
  const encoder = new TextEncoder();
  for (const physical of ics.split("\r\n")) expect(encoder.encode(physical).length).toBeLessThanOrEqual(75);
  const unfolded = ics.replace(/\r\n /g, "");
  expect(unfolded).toContain(`LOCATION:${place}`);
  expect(unfolded).toContain("SUMMARY:نشست Tracker");
  expect(ics.split("\r\n").some((l) => l.startsWith(" "))).toBe(true);
  await expect(page.getByTestId("session-toast")).toContainText("فایل تقویم دانلود شد.");
  await page.getByLabel("کجا", { exact: true }).fill("x".repeat(100));
  await expect(page.getByText("یه مکان بیشتر از این جا نداره.")).toBeVisible();
  await page.getByRole("button", { name: "تموم", exact: true }).click();
  await expect(page).toHaveURL(/\/today$/, { timeout: 15000 });
});

// Open-work "SR6: session.spec.ts has no 180 px reflow run": /session at 180 and 360 px, the look-back and the look-ahead, in en and fa.
for (const lang of ["en", "fa"] as const) {
  for (const width of [180, 360]) {
    test(`/session reflows at ${width} px in ${lang}: the look-back, the look-ahead and an opened row`, async ({ page, request }) => {
      test.setTimeout(150_000);
      await page.setViewportSize({ width, height: 2400 });
      const long = "A very long action title that has to wrap at one hundred and eighty pixels without any sideways scroll";
      const token = await seed(request, "2026-11-28", [
        { title: "Call the plumber", day: "2026-11-29", crossed: true },
        { title: long, day: "2026-11-29" },
        { title: "Old thing", day: "2026-11-20" },
        { title: long + " again", day: T0 },
      ]);
      await authenticateAs(page, token);
      if (lang === "fa") await page.addInitScript(() => window.localStorage.setItem("tracker.language", "fa"));
      await page.clock.setFixedTime(AT(T0));
      await page.goto("/session");
      await expect(page.getByTestId("look-back")).toBeVisible({ timeout: 15000 });
      expect(await page.evaluate(() => window.innerWidth), "the viewport is as narrow as asked").toBe(width);
      await expectReflow(page);

      await page.getByRole("button", { name: lang === "fa" ? "بقیه رو رد کن" : "Skip the rest" }).click();
      await expect(page.getByTestId("look-ahead")).toBeVisible({ timeout: 15000 });
      await expect(page.getByTestId("look-ahead-row").first()).toBeVisible();
      await expectReflow(page);
      if (width === 360 && lang === "en") await expectHitAreas(page, ["[data-testid=look-ahead] button"]);

      // An opened row, with its day chips, time and Later… date.
      await page.getByTestId("look-ahead-row").first().getByRole("button", { name: /^(More for|بیشتر برای)/ }).click();
      await page.getByRole("menuitem", { name: lang === "fa" ? "تاریخ و ساعت" : "Date and time" }).click();
      await page.getByTestId("look-ahead-row-panel").getByRole("button", { name: lang === "fa" ? "بعدتر…" : "Later…" }).click();
      await expectReflow(page);
      if (width === 360 && lang === "en") await expectHitAreas(page, ["[data-testid=look-ahead-row-panel] button"]);

      await page.getByRole("button", { name: lang === "fa" ? "ادامه" : "Continue", exact: true }).click();
      await expect(page.getByTestId("when-where")).toBeVisible();
      await expectReflow(page);
    });
  }
}
