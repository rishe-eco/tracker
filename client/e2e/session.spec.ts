import { createHmac } from "node:crypto";
import { test, expect, type APIRequestContext, type Page } from "@playwright/test";
import { authenticateAs, gqlAs, signUpFreshUser } from "./helpers/freshUser";
import { expectHitAreas } from "./helpers/hitArea";
import { expectReflow } from "./helpers/reflow";

/**
 * The session screens, part 1 (build plan §5 SR6): `/session`'s shell and the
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
  await expect(page.getByTestId("step-placeholder")).toBeVisible();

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
  await expect(page.getByTestId("step-placeholder")).toBeVisible();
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
  await expect(page.getByTestId("step-placeholder")).toBeVisible();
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
