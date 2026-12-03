import { test, expect } from "@playwright/test";
import { authenticate } from "./helpers/auth";
import { gql } from "./helpers/api";
import {
  ADD_ACTION,
  ADD_PROJECT,
  CREATE_FOCUS_PERIOD,
  DELETE_ACTION,
  DELETE_FOCUS_PERIOD,
  DELETE_PROJECT,
  GET_ACTIONS,
  GET_FOCUS_PERIOD_RANGES,
  GET_PROJECTS,
} from "../app/api/queries";
import { expectHitAreas } from "./helpers/hitArea";
import { expectReflow } from "./helpers/reflow";

function dateKey(offsetDays: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

const TODAY = dateKey(0);

async function clearAll(request: Parameters<typeof gql>[0]) {
  const { focusPeriodRanges } = await gql(request, GET_FOCUS_PERIOD_RANGES);
  for (const r of focusPeriodRanges) await gql(request, DELETE_FOCUS_PERIOD, { id: r.id });
  const { actions } = await gql(request, GET_ACTIONS);
  for (const a of actions) await gql(request, DELETE_ACTION, { id: a.id });
  const { projects } = await gql(request, GET_PROJECTS);
  for (const p of projects) await gql(request, DELETE_PROJECT, { id: p.id });
}

test.beforeEach(async ({ request }) => {
  // The first navigation of a run compiles a route's whole bundle in Vite's
  // dev server, which can run past the 30 s default on this app's size —
  // an environment cost, not a hang (brief-common's Debugging section).
  test.setTimeout(75_000);
  await clearAll(request);
});

// J2.11, AC-17, AC-19, AC-21, AC-75: Focus's own cross-out control and toast.
test("Focus: crossing an action moves it to today, keeps the row, and shows the Undo toast (J2.11, AC-75)", async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  const future = dateKey(5);
  const { addProject } = await gql(request, ADD_PROJECT, { title: "Beta launch", priority: "P" });
  await gql(request, ADD_ACTION, { title: "Fix login", projectId: addProject.id, tbd: future, priority: "P" });
  await gql(request, CREATE_FOCUS_PERIOD, {
    input: { title: "Push", startDate: TODAY, endDate: future, projectIds: [addProject.id] },
  });

  await authenticate(page);
  await page.goto("/focus");
  // Feedback item 1: the title is the control; View opens the action.
  await expect(page.getByRole("button", { name: "Cross out Fix login" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Fix login" })).toHaveCount(0);

  const control = page.getByTestId("cross-out-control").first();
  await expect(control).toHaveAttribute("aria-pressed", "false"); // AC-17: not a checkbox role
  await control.click();

  // AC-21: crossing never navigates.
  await expect(page).toHaveURL(/\/focus$/);
  await expect(control).toHaveAttribute("aria-pressed", "true");
  // AC-75: the row stays, progress is unaffected by crossing, and the quiet line shows.
  await expect(page.getByRole("button", { name: "Uncross Fix login" })).toBeVisible();
  await expect(page.getByText(/actions done/i)).toContainText("0");
  await expect(page.getByText("Moves at your next session")).toBeVisible();
  await expect(page.getByTestId("focus-undo-toast")).toContainText("Crossed out: Fix login");

  await expectHitAreas(page, ['[data-testid="cross-out-control"]']);

  await page.getByText("Undo").click();
  await expect(control).toHaveAttribute("aria-pressed", "false");
});

// J2.11, J2.11a, AC-18, AC-19, AC-55: the actions list — undated and future-dated items.
test("Actions list: crossing dates an undated item and moves a future one to today; uncrossing restores both (J2.11, J2.11a)", async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  const future = dateKey(5);
  const { addAction: undated } = await gql(request, ADD_ACTION, { title: "No date yet item", priority: "P" });
  const { addAction: dated } = await gql(request, ADD_ACTION, { title: "Future item", tbd: future, priority: "P" });

  await authenticate(page);
  await page.goto("/activities/actions");
  await expect(page.getByText("No date yet item")).toBeVisible();

  const undatedControl = page.getByRole("button", { name: "Cross out No date yet item" });
  const datedControl = page.getByRole("button", { name: "Cross out Future item" });
  await undatedControl.click();
  await datedControl.click();

  await expectHitAreas(page, ['[data-testid="cross-out-control"]']);

  // Both now planned on today (AC-19), read back from the server.
  await expect
    .poll(async () => {
      const { actions } = await gql(request, GET_ACTIONS);
      const byId: Record<string, any> = Object.fromEntries(actions.map((a: any) => [a.id, a]));
      return [byId[undated.id]?.tbd?.slice(0, 10), byId[dated.id]?.tbd?.slice(0, 10)];
    })
    .toEqual([TODAY, TODAY]);

  // Uncross both — same day, so each restores (AC-18, AC-55). Their accessible
  // names have flipped to "Uncross …" now that they're crossed.
  await page.getByRole("button", { name: "Uncross No date yet item" }).click();
  await page.getByRole("button", { name: "Uncross Future item" }).click();

  await expect
    .poll(async () => {
      const { actions } = await gql(request, GET_ACTIONS);
      const byId: Record<string, any> = Object.fromEntries(actions.map((a: any) => [a.id, a]));
      return [byId[undated.id]?.tbd, byId[dated.id]?.tbd?.slice(0, 10)];
    })
    .toEqual([null, future]);
});

// J2.12, AC-19, AC-54, AC-75: the project page.
test("Project page: crossing a future-dated item moves it to today, first-due unchanged, shows the quiet line (J2.12)", async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  const future = dateKey(5);
  const { addProject } = await gql(request, ADD_PROJECT, { title: "Tuesday project", priority: "P" });
  const { addAction } = await gql(request, ADD_ACTION, {
    title: "Tuesday item",
    projectId: addProject.id,
    tbd: future,
    priority: "P",
  });

  await authenticate(page);
  await page.goto("/activities/projects");
  await page.getByText("Tuesday project").click(); // opens the accordion
  await expect(page.getByText("Tuesday item")).toBeVisible();

  await page.getByTestId("cross-out-control").first().click();
  await expect(page.getByText("Moves at your next session")).toBeVisible();

  const { actions } = await gql(request, GET_ACTIONS);
  const updated = actions.find((a: any) => a.id === addAction.id);
  expect(updated.tbd.slice(0, 10)).toBe(TODAY);
  // AC-54 (first-due unchanged by the move) is proven at the API, where
  // firstDueKey is readable; it isn't on the GraphQL Action type (by design,
  // SR0's report) so there is nothing to assert here over the wire.
});

// J5.11 (fa once): the same control, read right to left, with no layout break.
test("fa: the cross-out control works and reads right to left", async ({ page, request }) => {
  const { addAction } = await gql(request, ADD_ACTION, { title: "تماس با سارا", priority: "P" });

  await authenticate(page);
  await page.addInitScript(() => window.localStorage.setItem("tracker.language", "fa"));
  await page.goto("/activities/actions");
  await expect(page.getByText("تماس با سارا")).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");

  await page.getByTestId("cross-out-control").first().click();
  await expect
    .poll(async () => {
      const { actions } = await gql(request, GET_ACTIONS);
      return actions.find((a: any) => a.id === addAction.id)?.tbd?.slice(0, 10);
    })
    .toBe(TODAY);
});

// SR9 item 5 (SR1's row): the cross-out control and its row at 180 px, in en and
// fa, on the actions list, Focus and the project page: no control outside the
// column, no sideways scroll. Screenshots go to .tmp/ for the reviewer's look.
for (const lang of ["en", "fa"] as const) {
  const open = async (page: Parameters<typeof authenticate>[0], path: string) => {
    await page.setViewportSize({ width: 180, height: 900 });
    await authenticate(page);
    if (lang === "fa") await page.addInitScript(() => window.localStorage.setItem("tracker.language", "fa"));
    await page.goto(path);
    await expect(page.locator("html")).toHaveAttribute("dir", lang === "fa" ? "rtl" : "ltr");
  };
  const LONG = "Send the quarterly numbers to the whole team before Friday";

  test(`the actions list reflows at 180 px in ${lang}: the cross-out control stays inside the column`, async ({ page, request }) => {
    await gql(request, ADD_ACTION, { title: LONG, tbd: dateKey(5), priority: "P" });
    await gql(request, ADD_ACTION, { title: "Short one", priority: "P" });
    await open(page, "/activities/actions");
    await expect(page.getByTestId("cross-out-control").first()).toBeVisible({ timeout: 15000 });
    await expectReflow(page, "main");
    await page.screenshot({ path: `.tmp/sr9-crossing-actions-${lang}-180.png`, fullPage: true });
  });

  test(`Focus reflows at 180 px in ${lang}: the cross-out control stays inside the column`, async ({ page, request }) => {
    const future = dateKey(5);
    const { addProject } = await gql(request, ADD_PROJECT, { title: "Beta launch", priority: "P" });
    await gql(request, ADD_ACTION, { title: LONG, projectId: addProject.id, tbd: future, priority: "P" });
    await gql(request, CREATE_FOCUS_PERIOD, {
      input: { title: "Push", startDate: TODAY, endDate: future, projectIds: [addProject.id] },
    });
    await open(page, "/focus");
    await expect(page.getByTestId("cross-out-control").first()).toBeVisible({ timeout: 15000 });
    await page.getByTestId("cross-out-control").first().click();
    await expect(page.getByTestId("cross-out-control").first()).toHaveAttribute("aria-pressed", "true");
    await expectReflow(page, "main");
    await page.screenshot({ path: `.tmp/sr9-crossing-focus-${lang}-180.png`, fullPage: true });
  });

  test(`the project page reflows at 180 px in ${lang}: the cross-out control stays inside the column`, async ({ page, request }) => {
    const { addProject } = await gql(request, ADD_PROJECT, { title: "Beta launch", priority: "P" });
    await gql(request, ADD_ACTION, { title: LONG, projectId: addProject.id, tbd: dateKey(5), priority: "P" });
    await gql(request, ADD_ACTION, { title: "Short one", projectId: addProject.id, priority: "P" });
    await open(page, "/activities/projects");
    await page.getByText("Beta launch").first().click();
    await expect(page.getByTestId("cross-out-control").first()).toBeVisible({ timeout: 15000 });
    await expectReflow(page, "main");
    await page.screenshot({ path: `.tmp/sr9-crossing-project-${lang}-180.png`, fullPage: true });
  });
}
