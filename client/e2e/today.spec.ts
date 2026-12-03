import { test, expect, type Page } from "@playwright/test";
import { authenticate } from "./helpers/auth";
import { gql } from "./helpers/api";
import {
  ADD_ACTION, DELETE_ACTION, GET_ACTIONS, GET_PROJECTS, DELETE_PROJECT, ADD_PROJECT, GET_JOURNALS, CREATE_JOURNAL,
} from "../app/api/queries";
import { expectHitAreas } from "./helpers/hitArea";
import { expectReflow } from "./helpers/reflow";

function dateKey(offsetDays: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

const TODAY = dateKey(0);

async function clearActionsAndProjects(request: Parameters<typeof gql>[0]) {
  // Actions must be cleared before projects (project delete sets projectId to null via SetNull)
  const { actions } = await gql(request, GET_ACTIONS);
  for (const a of actions) {
    await gql(request, DELETE_ACTION, { id: a.id });
  }
  const { projects } = await gql(request, GET_PROJECTS);
  for (const p of projects) {
    await gql(request, DELETE_PROJECT, { id: p.id });
  }
}

test.beforeEach(async ({ request }) => {
  // The first navigation of a run compiles the route's bundle in Vite's dev
  // server, which can run past the 30 s default on this app's size — an
  // environment cost, not a hang (brief-common's Debugging section).
  test.setTimeout(75_000);
  await clearActionsAndProjects(request);
});

/**
 * A drag by the row itself (feedback item 2): with a mouse the row lifts
 * after a few pixels of movement. It starts on the row's own padding, below
 * the title, as a person grabbing the row would.
 */
async function dragRow(page: Page, fromRowTitle: string, toRowTitle: string) {
  const fromRow = page.getByTestId("today-row").filter({ hasText: fromRowTitle });
  const toRow = page.getByTestId("today-row").filter({ hasText: toRowTitle });
  const fromBox = await fromRow.boundingBox();
  const toBox = await toRow.boundingBox();
  if (!fromBox || !toBox) throw new Error("drag source or target not visible");
  const x = fromBox.x + fromBox.width * 0.4;
  await page.mouse.move(x, fromBox.y + fromBox.height - 3);
  await page.mouse.down();
  await page.mouse.move(x, toBox.y + toBox.height / 2, { steps: 12 });
  await page.mouse.up();
}

// J1.1, AC-3, AC-8: Today opens with nothing before the list.
test("Today opens with the session line, no Organize/Review button, no wizard (J1.1)", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await authenticate(page);
  await page.goto("/today");

  await expect(page.getByRole("heading", { name: "Today" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Organize" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Review" })).toHaveCount(0);
  // Five forms (§4.1): this user's first visit reads "Plan your next days".
  await expect(page.getByTestId("session-line")).toBeVisible();
  await expect(page.getByTestId("session-line")).toContainText("Plan your next days");
  await expect(page.getByRole("link", { name: "Start" })).toBeVisible();
});

// J2.13a, AC-68: an empty day.
test('an empty day shows "Nothing on today." with no fold and no illustration (AC-68)', async ({ page }) => {
  await authenticate(page);
  await page.goto("/today");
  await expect(page.getByText("Nothing on today.")).toBeVisible({ timeout: 8000 });
  await expect(page.getByText("Crossed out")).toHaveCount(0);
});

// J1.3, AC-9, AC-15: timed rows by start time, then "Any time"; overlapping timed rows carry the amber mark.
test('timed rows order by start time, then "Any time"; overlapping rows carry the Overlaps mark (J1.3)', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await gql(request, ADD_ACTION, {
    title: "Review draft", tbd: TODAY, priority: "P", estimatedTimeMinutes: 60, startTimeOfDay: "10:00",
  });
  await gql(request, ADD_ACTION, {
    title: "Team call", tbd: TODAY, priority: "P", estimatedTimeMinutes: 60, startTimeOfDay: "10:30",
  });
  await gql(request, ADD_ACTION, { title: "Call the plumber", tbd: TODAY, priority: "P", startTimeOfDay: "08:30" });
  await gql(request, ADD_ACTION, { title: "Read chapter 3", tbd: TODAY, priority: "P" });

  await authenticate(page);
  await page.goto("/today");
  await expect(page.getByText("Call the plumber")).toBeVisible({ timeout: 8000 });

  const rows = page.getByTestId("today-row");
  await expect(rows).toHaveCount(4);
  await expect(rows.nth(0)).toContainText("Call the plumber"); // 08:30, earliest
  await expect(rows.nth(1)).toContainText("Review draft"); // 10:00
  await expect(rows.nth(2)).toContainText("Team call"); // 10:30
  await expect(page.getByText("Any time")).toBeVisible();
  await expect(rows.nth(3)).toContainText("Read chapter 3"); // untimed, after "Any time"

  await expect(page.getByTestId("overlap-mark").first()).toHaveAttribute("aria-label", "Overlaps");
  // Only the two overlapping timed rows carry the mark.
  await expect(page.getByTestId("overlap-mark")).toHaveCount(2);
});

// J2.1a, J2.2, J2.3, AC-14, AC-18, AC-22: crossing, the fold, and uncrossing.
test("crossing strikes a row and moves it into the closed fold; the fold is hidden until something is crossed; uncrossing restores its place (J2.2, J2.3)", async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await gql(request, ADD_ACTION, { title: "Call the plumber", tbd: TODAY, priority: "P" });
  await gql(request, ADD_ACTION, { title: "Read chapter 3", tbd: TODAY, priority: "P" });

  await authenticate(page);
  await page.goto("/today");
  await expect(page.getByText("Call the plumber")).toBeVisible({ timeout: 8000 });

  // J2.1a: nothing crossed yet, no fold.
  await expect(page.getByText("Crossed out")).toHaveCount(0);

  const control = page.getByRole("button", { name: "Cross out Call the plumber" });
  await expectHitAreas(page, ['[data-testid="cross-out-control"]']);
  await control.click();

  // The row left the open list at once and now sits only in the closed fold
  // (no time line there: just the title, which uncrosses, and View and More).
  await expect(page.getByTestId("today-row").filter({ hasText: "Call the plumber" })).toHaveCount(0);
  const fold = page.getByRole("button", { name: "Crossed out" });
  await expect(fold).toBeVisible();
  await expect(fold).toHaveAttribute("aria-expanded", "false");

  await fold.click();
  const uncross = page.getByRole("button", { name: "Uncross Call the plumber" });
  await expect(uncross).toBeVisible();
  await expect(uncross).toHaveAttribute("aria-pressed", "true");

  // Uncrossing on the same day returns it to the open list (AC-18).
  await uncross.click();
  await expect(page.getByTestId("today-row").filter({ hasText: "Call the plumber" })).toBeVisible();
});

// AC-11, AC-74: Move up/down, now in the row's More menu (feedback item 1), and the order survives a reload.
test("Move up reorders within \"Any time\", and the order survives a reload (AC-11, AC-74)", async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await gql(request, ADD_ACTION, { title: "Read chapter 3", tbd: TODAY, priority: "P" });
  await gql(request, ADD_ACTION, { title: "Stretch", tbd: TODAY, priority: "P" });

  await authenticate(page);
  await page.goto("/today");
  await expect(page.getByText("Read chapter 3")).toBeVisible({ timeout: 8000 });

  let rows = page.getByTestId("today-row");
  await expect(rows.nth(0)).toContainText("Read chapter 3");
  await expect(rows.nth(1)).toContainText("Stretch");

  await expectHitAreas(page, ["[data-row-actions] > button"]);

  // The second row's More, then Move up (W27): same effect as a drag.
  await page.getByRole("button", { name: "More for Stretch" }).click();
  await page.getByRole("menuitem", { name: "Move up" }).click();

  rows = page.getByTestId("today-row");
  await expect(rows.nth(0)).toContainText("Stretch");
  await expect(rows.nth(1)).toContainText("Read chapter 3");

  await page.reload();
  await expect(page.getByText("Stretch")).toBeVisible({ timeout: 8000 });
  rows = page.getByTestId("today-row");
  await expect(rows.nth(0)).toContainText("Stretch");
  await expect(rows.nth(1)).toContainText("Read chapter 3");
});

// W6, W27: a drop across start times is refused and the row slides back.
test("a drag across start times is refused and the row slides back, with no message (W6, W27)", async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await gql(request, ADD_ACTION, { title: "Gym", tbd: TODAY, priority: "P", startTimeOfDay: "09:00" });
  await gql(request, ADD_ACTION, { title: "Stretch", tbd: TODAY, priority: "P" });

  await authenticate(page);
  await page.goto("/today");
  await expect(page.getByText("Gym")).toBeVisible({ timeout: 8000 });
  await expect(page.getByText("Stretch")).toBeVisible();

  await dragRow(page, "Stretch", "Gym");

  // Nothing moved: the timed row is still first, "Stretch" still under "Any time".
  const rows = page.getByTestId("today-row");
  await expect(rows.nth(0)).toContainText("Gym");
  await expect(rows.nth(1)).toContainText("Stretch");
  await expect(page.getByText(/didn't load|Not saved/i)).toHaveCount(0);
});

// Feedback item 2: hold the row and drag it; no handle, nothing crossed, and the order is kept.
test("dragging a row by itself reorders within its group, crosses nothing, and survives a reload", async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await gql(request, ADD_ACTION, { title: "Read chapter 3", tbd: TODAY, priority: "P" });
  await gql(request, ADD_ACTION, { title: "Stretch", tbd: TODAY, priority: "P" });

  await authenticate(page);
  await page.goto("/today");
  await expect(page.getByText("Stretch")).toBeVisible({ timeout: 8000 });
  await expect(page.getByRole("button", { name: /^Reorder/ })).toHaveCount(0);
  await expect(page.getByRole("checkbox")).toHaveCount(0);

  await dragRow(page, "Stretch", "Read chapter 3");

  let rows = page.getByTestId("today-row");
  await expect(rows.nth(0)).toContainText("Stretch");
  await expect(rows.nth(1)).toContainText("Read chapter 3");
  await expect(page.getByRole("button", { name: "Crossed out" })).toHaveCount(0);

  await page.reload();
  await expect(page.getByText("Stretch")).toBeVisible({ timeout: 8000 });
  rows = page.getByTestId("today-row");
  await expect(rows.nth(0)).toContainText("Stretch");
  await expect(rows.nth(1)).toContainText("Read chapter 3");
});

// Feedback item 3: an item captured onto today with no time can be given one from Today itself.
test("More's Date and time gives an untimed row a time, and View opens it with Back to Today", async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await gql(request, ADD_ACTION, { title: "Call the plumber", tbd: TODAY, priority: "P" });

  await authenticate(page);
  await page.goto("/today");
  const row = page.getByTestId("today-row").filter({ hasText: "Call the plumber" });
  await expect(row).toBeVisible({ timeout: 8000 });

  await page.getByRole("button", { name: "More for Call the plumber" }).click();
  await page.getByRole("menuitem", { name: "Date and time" }).click();
  await page.getByLabel("Time", { exact: true }).fill("14:30");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(row).toContainText("14:30");
  await expect(page.getByRole("button", { name: "Crossed out" })).toHaveCount(0);

  await page.getByRole("button", { name: "View Call the plumber" }).click();
  await expect(page).toHaveURL(/\/activities\/action\//);
  await page.getByRole("link", { name: "← Back to Today" }).click();
  await expect(page).toHaveURL(/\/today$/);
});

// Plates 1, 2: desktop, one narrow column, no side panel (§4.9).
test("Today at desktop width: session line, list and fold work the same way (1200 px)", async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 1200, height: 900 });
  const { addProject } = await gql(request, ADD_PROJECT, { title: "Backend", priority: "P" });
  await gql(request, ADD_ACTION, {
    title: "Fix the bug", tbd: TODAY, projectId: addProject.id, priority: "P", estimatedTimeMinutes: 30,
    startTimeOfDay: "09:00",
  });

  await authenticate(page);
  await page.goto("/today");

  await expect(page.getByText("Fix the bug")).toBeVisible({ timeout: 8000 });
  await expect(page.getByText("Backend")).toBeVisible();
  await expect(page.getByTestId("session-line")).toBeVisible();

  await page.getByRole("button", { name: "Cross out Fix the bug" }).click();
  await expect(page.getByRole("button", { name: "Crossed out" })).toBeVisible();
});

// The reflow rule (review checklist §4, design checklist §4): at 180 px and
// 360 px, in en and fa, every control on a full Today sits inside the content
// column and nothing scrolls sideways — timed rows with the Overlaps mark and
// a project, "Any time", an open Move up/down menu, and the open fold. The
// build plan's §5 SR2 Tests line names 180 px; the card left it to verify.
// Screenshots go to .tmp/ for the reviewer's look (light scheme; nothing sets
// `.dark` yet).
for (const lang of ["en", "fa"] as const) {
  for (const width of [180, 360]) {
    test(`a full Today reflows at ${width} px in ${lang}: no control outside the column, no sideways scroll`, async ({
      page,
      request,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      // verify --milestone MS1: a journal, so Today's journal quick-add renders
      // as it does after journals.spec in a full run, whatever ran before.
      const { journals } = await gql(request, GET_JOURNALS, { includeArchived: false });
      if (journals.length === 0) await gql(request, CREATE_JOURNAL, { title: "Work Log" });
      const { addProject } = await gql(request, ADD_PROJECT, { title: "Backend", priority: "P" });
      await gql(request, ADD_ACTION, {
        title: "Review the quarterly draft with the whole team", tbd: TODAY, projectId: addProject.id,
        priority: "P", estimatedTimeMinutes: 60, startTimeOfDay: "10:00",
      });
      await gql(request, ADD_ACTION, {
        title: "Team call", tbd: TODAY, priority: "P", estimatedTimeMinutes: 60, startTimeOfDay: "10:30",
      });
      await gql(request, ADD_ACTION, { title: "Read chapter 3", tbd: TODAY, priority: "P" });
      await gql(request, ADD_ACTION, { title: "Stretch", tbd: TODAY, priority: "P" });
      await gql(request, ADD_ACTION, { title: "Call the plumber", tbd: TODAY, priority: "P" });

      await authenticate(page);
      if (lang === "fa") await page.addInitScript(() => window.localStorage.setItem("tracker.language", "fa"));
      await page.goto("/today");
      await expect(page.getByText("Call the plumber")).toBeVisible({ timeout: 8000 });
      await expect(page.locator("html")).toHaveAttribute("dir", lang === "fa" ? "rtl" : "ltr");
      await expect(page.getByTestId("session-line")).toBeVisible();
      await expectReflow(page, "main");
      // verify SR2: a row's meta line (time, project or source) stays inside
      // its text column, never running under the handle at 180 px.
      const spill = await page.evaluate(() => {
        const out: string[] = [];
        document.querySelectorAll('[data-testid="today-row-meta"]').forEach((meta) => {
          const col = (meta.parentElement as HTMLElement).getBoundingClientRect();
          meta.querySelectorAll(":scope > *").forEach((el) => {
            const r = el.getBoundingClientRect();
            if (r.left < col.left - 1 || r.right > col.right + 1) out.push((el.textContent ?? "").trim());
          });
        });
        return out;
      });
      expect(spill, "meta text running outside its row's text column").toEqual([]);

      // Cross one, open the fold, open a Move up/down menu.
      await page.getByTestId("today-row").filter({ hasText: "Call the plumber" }).getByTestId("cross-out-control").click();
      await expect(page.getByTestId("today-row").filter({ hasText: "Call the plumber" })).toHaveCount(0);
      const fold = page.getByRole("button", { name: lang === "fa" ? "خط‌خورده‌ها" : "Crossed out" });
      await fold.click();
      await expect(fold).toHaveAttribute("aria-expanded", "true");
      await page.getByTestId("today-row").filter({ hasText: "Stretch" }).getByRole("button", { name: /^(More for|بیشتر برای)/ }).click();
      await expect(page.getByRole("menuitem").first()).toBeVisible();
      await expectReflow(page, "main");
      await page.screenshot({ path: `.tmp/sr2-verify-today-${lang}-${width}.png`, fullPage: true });
    });
  }
}
