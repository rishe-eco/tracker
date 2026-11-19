import { test, expect, type Page } from "@playwright/test";
import { authenticate } from "./helpers/auth";
import { gql } from "./helpers/api";
import { ADD_ACTION, DELETE_ACTION, GET_ACTIONS, GET_PROJECTS, DELETE_PROJECT, ADD_PROJECT } from "../app/api/queries";
import { expectHitAreas } from "./helpers/hitArea";

function dateKey(offsetDays: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
const TODAY = dateKey(0);

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
/** The "next named weekday" chip (SR3 decision 1): the day after tomorrow, by its weekday name. */
function weekdayChipName(): string {
  const d = new Date();
  d.setDate(d.getDate() + 2);
  return WEEKDAYS[d.getDay()];
}

const CAPTURE_MUTATION = `
  mutation CaptureAction($title: String!, $todayKey: String!, $dateKey: String, $noDate: Boolean) {
    captureAction(title: $title, todayKey: $todayKey, dateKey: $dateKey, noDate: $noDate) { id }
  }
`;

async function clearAll(request: Parameters<typeof gql>[0]) {
  const { actions } = await gql(request, GET_ACTIONS);
  for (const a of actions) await gql(request, DELETE_ACTION, { id: a.id });
  const { projects } = await gql(request, GET_PROJECTS);
  for (const p of projects) await gql(request, DELETE_PROJECT, { id: p.id });
}

test.beforeEach(async ({ request }) => {
  // The first navigation of a run compiles a route's bundle in Vite's dev
  // server, which can run past 30 s here: an environment cost, not a hang.
  test.setTimeout(75_000);
  await clearAll(request);
});

const sheet = (page: Page) => page.getByRole("dialog", { name: /New action|کار جدید/ });
const titleField = (page: Page) => sheet(page).getByRole("textbox").first();
/**
 * The capture toast, by its role and its test id: once Today holds a row,
 * @dnd-kit's live region is a second `role="status"` on the page.
 */
const captureToast = (page: Page) => page.locator('[role="status"][data-testid="capture-toast"]');

/** The physical N key on a Persian layout types د: same `code`, another `key`. */
async function pressPhysicalN(page: Page, lang: "en" | "fa") {
  if (lang === "fa") {
    await page.evaluate(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "د", code: "KeyN", bubbles: true, cancelable: true }));
    });
  } else {
    await page.keyboard.press("KeyN");
  }
}

async function savedActions(request: Parameters<typeof gql>[0]) {
  const { actions } = await gql(request, GET_ACTIONS);
  return actions as Array<any>;
}

// AC-23: the control sits in the top bar of every protected page, never on sign-in.
test("the top bar's Add control is on protected pages and absent on /login and /register (AC-23)", async ({ page }) => {
  await page.goto("/login");
  await expect(page.getByTestId("app-top-bar")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Add", exact: true })).toHaveCount(0);
  await page.goto("/register");
  await expect(page.getByTestId("app-top-bar")).toHaveCount(0);

  await authenticate(page);
  for (const path of ["/today", "/activities", "/settings"]) {
    await page.goto(path);
    await expect(page.getByTestId("app-top-bar")).toBeVisible({ timeout: 15000 });
    await expect(page.getByRole("button", { name: "Add", exact: true })).toBeVisible();
  }
});

// J2.7, AC-23, AC-24, AC-27: N, a title, Enter.
test("N opens capture on Today; a title and Enter save to today and say so; focus is not left in the sheet (J2.7)", async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await authenticate(page);
  await page.goto("/today");
  await expect(page.getByText("Nothing on today.")).toBeVisible({ timeout: 15000 });

  await pressPhysicalN(page, "en");
  await expect(sheet(page)).toBeVisible();
  await expect(titleField(page)).toBeFocused(); // AC-27: starts on the title
  await titleField(page).fill("Book dentist");
  await page.keyboard.press("Enter");

  await expect(sheet(page)).toHaveCount(0);
  await expect(captureToast(page)).toHaveText("Added to today");
  // On Today an item added to today appears in its place at once, under "Any time".
  await expect(page.getByTestId("today-row").filter({ hasText: "Book dentist" })).toBeVisible();
  await expect(page.getByText("Any time")).toBeVisible();
  await expect(page.locator("[aria-modal='true']")).toHaveCount(0);

  const [action] = (await savedActions(request)).filter((a) => a.title === "Book dentist");
  expect(action.tbd?.slice(0, 10)).toBe(TODAY);
  expect(action.reviewSetting).toBe("ask");
  expect(action.project).toBeNull();
  expect(action.estimatedTimeMinutes).toBeNull();
  expect(action.startTimeOfDay).toBeNull();
});

// J2.8, AC-23: a typed n belongs to the field.
test("an n typed in a text field is typed, and capture does not open (J2.8)", async ({ page }) => {
  await authenticate(page);
  await page.goto("/activities/action");
  const title = page.locator("#title");
  await expect(title).toBeVisible({ timeout: 15000 });
  await title.focus();
  await page.keyboard.press("n");
  await expect(title).toHaveValue("n");
  await expect(sheet(page)).toHaveCount(0);
});

// J2.9, AC-24, AC-26: the control, a named day, no time.
test("the top-bar Add control saves a chosen weekday with no estimate and no time (J2.9)", async ({ page, request }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await authenticate(page);
  await page.goto("/today");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(sheet(page)).toBeVisible();
  await titleField(page).fill("Order tiles");
  // On a phone the day starts as one chip; tapping Today shows the rest (W9).
  await sheet(page).getByRole("button", { name: "Today" }).click();
  await sheet(page).getByRole("button", { name: weekdayChipName() }).click();
  await sheet(page).getByRole("button", { name: "Add", exact: true }).click();

  await expect(captureToast(page)).toHaveText(`Added to ${weekdayChipName()}`);
  const [action] = (await savedActions(request)).filter((a) => a.title === "Order tiles");
  expect(action.tbd?.slice(0, 10)).toBe(dateKey(2));
  expect(action.estimatedTimeMinutes).toBeNull();
  expect(action.startTimeOfDay).toBeNull();
});

test("No date yet saves with no date, and says so", async ({ page, request }) => {
  await authenticate(page);
  await page.goto("/today");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await titleField(page).fill("Someday maybe");
  await sheet(page).getByRole("button", { name: "Today" }).click();
  await sheet(page).getByRole("button", { name: "No date yet" }).click();
  await sheet(page).getByRole("button", { name: "Add", exact: true }).click();
  await expect(captureToast(page)).toHaveText("Added, no date");
  const [action] = (await savedActions(request)).filter((a) => a.title === "Someday maybe");
  expect(action.tbd).toBeNull();
});

// J2.10, AC-23, AC-64: the physical key on a Persian layout.
test("in fa the physical N key (it types د) opens capture, right to left, with nothing overflowing at 360 px (J2.10)", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await authenticate(page);
  await page.addInitScript(() => window.localStorage.setItem("tracker.language", "fa"));
  await page.goto("/today");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.getByTestId("app-top-bar")).toBeVisible({ timeout: 15000 });

  await pressPhysicalN(page, "fa");
  await expect(sheet(page)).toBeVisible();
  await expect(titleField(page)).toBeFocused();
  await sheet(page).getByRole("button", { name: "امروز" }).click();
  await sheet(page).getByRole("button", { name: "ساعت" }).click();
  await expect(sheet(page).locator('input[type="time"]')).toHaveAttribute("dir", "ltr");

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
  expect(overflow, "the page scrolls sideways with capture open").toBe(false);
  await page.screenshot({ path: ".tmp/sr3-capture-fa-360.png" });
});

// J5.1, AC-25
test("three spaces and 201 characters are refused beside the title; nothing is saved; the text stays (J5.1)", async ({
  page,
  request,
}) => {
  await authenticate(page);
  await page.goto("/today");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await titleField(page).fill("   ");
  await page.keyboard.press("Enter");
  await expect(sheet(page).getByRole("alert")).toHaveText("Give it a title.");
  await expect(sheet(page)).toBeVisible();

  const long = "a".repeat(201);
  await titleField(page).fill(long);
  await page.keyboard.press("Enter");
  await expect(sheet(page).getByRole("alert")).toHaveText("Keep the title to 200 characters.");
  await expect(titleField(page)).toHaveValue(long);
  expect(await savedActions(request)).toHaveLength(0);
});

// J5.2, AC-27, W12
test("Escape with a title typed closes without saving and returns focus; so does a click outside (J5.2)", async ({
  page,
  request,
}) => {
  await authenticate(page);
  await page.goto("/today");
  const add = page.getByRole("button", { name: "Add", exact: true });
  await add.click();
  await titleField(page).fill("Half typed");
  await page.keyboard.press("Escape");
  await expect(sheet(page)).toHaveCount(0);
  await expect(add).toBeFocused();

  await add.click();
  await titleField(page).fill("Half typed again");
  await page.mouse.click(5, 5); // on the dimmed page, outside the panel
  await expect(sheet(page)).toHaveCount(0);
  expect(await savedActions(request)).toHaveLength(0);
});

// AC-27: the trap
test("Tab stays inside the sheet", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await authenticate(page);
  await page.goto("/today");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(titleField(page)).toBeFocused();
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press("Tab");
    const inside = await page.evaluate(() => !!document.activeElement?.closest("[data-testid='capture-sheet']"));
    expect(inside, `focus left the sheet after ${i + 1} Tabs`).toBe(true);
  }
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press("Shift+Tab");
    const inside = await page.evaluate(() => !!document.activeElement?.closest("[data-testid='capture-sheet']"));
    expect(inside, `focus left the sheet after ${i + 1} Shift+Tabs`).toBe(true);
  }
});

// J5.3, AC-71: the picker, and a crafted request
test("the date picker offers today onward, and the server refuses yesterday (J5.3, AC-71)", async ({ page, request }) => {
  await authenticate(page);
  await page.goto("/today");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await sheet(page).getByRole("button", { name: "Today" }).click();
  await sheet(page).getByRole("button", { name: "Pick a date…" }).click();
  await expect(sheet(page).locator('input[type="date"]')).toHaveAttribute("min", TODAY);

  await expect(
    gql(request, CAPTURE_MUTATION, { title: "Crafted", todayKey: TODAY, dateKey: dateKey(-1) })
  ).rejects.toThrow("Capture can't date an item before today.");
  expect(await savedActions(request)).toHaveLength(0);
});

// PD-16: hit areas; reflow at 180 px
test("capture's controls have 44 px hit areas, and the sheet reflows at 180 px", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await authenticate(page);
  await page.goto("/today");
  await expectHitAreas(page, ['[data-testid="app-top-bar"] button']);
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await sheet(page).getByRole("button", { name: "Today" }).click();
  await sheet(page).getByRole("button", { name: "Time" }).click();
  await expectHitAreas(page, ['[data-testid="capture-sheet"] button']);

  await page.setViewportSize({ width: 180, height: 900 });
  const outside = await page.evaluate(async () => {
    await document.fonts.ready;
    const out: string[] = [];
    document.querySelectorAll("[data-testid='capture-sheet'] button, [data-testid='capture-sheet'] input").forEach((el) => {
      const r = (el as HTMLElement).getBoundingClientRect();
      if (r.width === 0 && r.height === 0) return;
      if (r.left < -1 || r.right > window.innerWidth + 1) {
        out.push(`${(el.textContent || el.getAttribute("aria-label") || el.tagName).trim().slice(0, 30)} [${Math.round(r.left)}..${Math.round(r.right)}]`);
      }
    });
    return { out, scrolls: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1 };
  });
  expect(outside.out, "capture controls outside the 180 px viewport").toEqual([]);
  expect(outside.scrolls, "the page scrolls sideways at 180 px").toBe(false);
  await page.screenshot({ path: ".tmp/sr3-capture-en-180.png" });
});

// Owed to this stage by SR2: a "just to know" row on Today.
test("a 'just to know' row on Today has no cross-out control and reads 'just to know' where the project would be", async ({
  page,
  request,
}) => {
  const { addProject } = await gql(request, ADD_PROJECT, { title: "Backend", priority: "P" });
  await gql(request, ADD_ACTION, { title: "Water the plants", tbd: TODAY, priority: "P", reviewSetting: "justToKnow" });
  await gql(request, ADD_ACTION, { title: "Fix the bug", tbd: TODAY, projectId: addProject.id, priority: "P" });

  await authenticate(page);
  await page.goto("/today");
  const known = page.getByTestId("today-row").filter({ hasText: "Water the plants" });
  await expect(known).toBeVisible({ timeout: 15000 });
  await expect(known.getByTestId("cross-out-control")).toHaveCount(0);
  await expect(known).toContainText("just to know");
  // The ordinary row beside it keeps its control and shows its project.
  const ordinary = page.getByTestId("today-row").filter({ hasText: "Fix the bug" });
  await expect(ordinary.getByTestId("cross-out-control")).toHaveCount(1);
  await expect(ordinary).toContainText("Backend");
});
