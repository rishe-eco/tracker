/**
 * Today's states (build plan §5 SR2): the "Crossed out" fold hidden when
 * nothing is crossed (AC-68, J2.1a), and a failed load showing the one line
 * with Try again rather than the empty line (W28, D-6) — proven here per the
 * card rather than driven in a browser.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent, within } from "@testing-library/react";
import TodayPage from "~/components/today/TodayPage";

let dayListResult: any[] | null = [];
let dayListShouldFail = false;
let orderDayShouldFail = false;
let setCrossedShouldFail = false;
let rhythmStatusResult: any = {
  state: "first",
  switchDateKey: "2026-11-18",
  spacingDays: 3,
  nextDueKey: null,
  inProgressSessionId: null,
};

const mockCall = vi.fn(async (opts?: any) => {
  const q = String(opts?.query ?? "");
  if (q.includes("GetDayList")) {
    if (dayListShouldFail) return null;
    return { dayList: dayListResult };
  }
  if (q.includes("OrderDay")) return orderDayShouldFail ? null : { orderDay: true };
  if (q.includes("SetCrossed")) {
    if (setCrossedShouldFail) return null;
    return { setCrossed: { action: { id: opts.variables.id, crossedPending: opts.variables.crossed }, moved: false } };
  }
  if (q.includes("GetRhythmStatus")) return { rhythmStatus: rhythmStatusResult };
  if (q.includes("RunActionGathering")) return { runActionGathering: { dateKeysProcessed: [], actionsCreated: 0 } };
  if (q.includes("SkillDueReviews")) return { skillDueReviews: [] };
  if (q.includes("DueSkillProbes")) return { dueSkillProbes: [] };
  if (q.includes("GetTimeThemesForDate")) return { timeThemesForDate: [] };
  return {};
});

vi.mock("~/api/useApi", () => ({ useApi: () => ({ call: mockCall }) }));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) =>
      opts && Object.keys(opts).length ? `${key} ${JSON.stringify(opts)}` : key,
    i18n: { language: "en", dir: () => "ltr" },
  }),
  initReactI18next: { type: "3rdParty", init: () => {} },
}));

vi.mock("react-router", () => ({
  useNavigate: () => vi.fn(),
  Link: ({ to, children, className }: any) => (
    <a href={typeof to === "string" ? to : "#"} className={className}>
      {children}
    </a>
  ),
}));

vi.mock("~/components/onboarding/ModuleIntroOverlay", () => ({ default: () => null }));
vi.mock("~/components/journals/JournalQuickAdd", () => ({ default: () => null }));

function action(id: string, title: string, extra: any = {}) {
  return {
    id,
    title,
    startTimeOfDay: null,
    estimatedTimeMinutes: null,
    isGathered: false,
    sourceType: null,
    actionFate: null,
    crossedPending: false,
    reviewSetting: "ask",
    project: null,
    ...extra,
  };
}

beforeEach(() => {
  mockCall.mockClear();
  dayListResult = [];
  dayListShouldFail = false;
  setCrossedShouldFail = false;
  orderDayShouldFail = false;
  rhythmStatusResult = {
    state: "first",
    switchDateKey: "2026-11-18",
    spacingDays: 3,
    nextDueKey: null,
    inProgressSessionId: null,
  };
});

describe("Today — states", () => {
  it('shows "Nothing on today." with no fold when the day is empty (AC-68)', async () => {
    dayListResult = [];
    render(<TodayPage />);
    await waitFor(() => expect(screen.getByText("rhythm.today.empty")).not.toBeNull());
    expect(screen.queryByText("rhythm.today.crossedOutFold")).toBeNull();
  });

  it("hides the fold while nothing is crossed, even with items on the list", async () => {
    dayListResult = [{ action: action("a1", "Read chapter 3"), crossed: false, overlaps: false }];
    render(<TodayPage />);
    await waitFor(() => expect(screen.getByText("Read chapter 3")).not.toBeNull());
    expect(screen.queryByText("rhythm.today.crossedOutFold")).toBeNull();
  });

  it("shows the closed fold once something is crossed, and its rows only after it opens", async () => {
    dayListResult = [
      { action: action("a1", "Read chapter 3"), crossed: false, overlaps: false },
      { action: action("a2", "Call the plumber"), crossed: true, overlaps: false },
    ];
    render(<TodayPage />);
    await waitFor(() => expect(screen.getByText("rhythm.today.crossedOutFold")).not.toBeNull());
    expect(screen.queryByText("Call the plumber")).toBeNull();
    screen.getByText("rhythm.today.crossedOutFold").click();
    await waitFor(() => expect(screen.getByText("Call the plumber")).not.toBeNull());
  });

  // Re-review item 5: a failed save keeps the row as the person left it and
  // shows "Not saved." where they can see it, not in the closed fold.
  it("a failed cross stays crossed, with Not saved. on the open list (re-review item 5)", async () => {
    dayListResult = [{ action: action("a1", "Read chapter 3"), crossed: false, overlaps: false }];
    setCrossedShouldFail = true;
    render(<TodayPage />);
    await waitFor(() => expect(screen.getByText("Read chapter 3")).not.toBeNull());
    fireEvent.click(screen.getByTestId("cross-out-control"));
    await waitFor(() => expect(screen.getByText("rhythm.notSaved.message")).not.toBeNull());
    expect(screen.getByTestId("cross-out-control").getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByText("Read chapter 3")).not.toBeNull();
  });

  it('shows "Today didn\'t load." with Try again on a failed load, never the empty line (W28, D-6)', async () => {
    dayListShouldFail = true;
    render(<TodayPage />);
    await waitFor(() => expect(screen.getByText("rhythm.today.loadError")).not.toBeNull());
    expect(screen.getByText("rhythm.today.tryAgain")).not.toBeNull();
    expect(screen.queryByText("rhythm.today.empty")).toBeNull();
    // The session line comes from the same load, so it's absent too (W28).
    expect(screen.queryByTestId("session-line")).toBeNull();
  });

  // verify SR2: Try again re-ran only the load, so a first load that failed
  // left gathering (W7) unrun until the next page load.
  it("Try again after a failed load also runs gathering, as the first load does (W7)", async () => {
    dayListShouldFail = true;
    render(<TodayPage />);
    await waitFor(() => expect(screen.getByText("rhythm.today.tryAgain")).not.toBeNull());
    expect(mockCall.mock.calls.some(([o]: any) => String(o?.query).includes("RunActionGathering"))).toBe(false);
    dayListShouldFail = false;
    fireEvent.click(screen.getByText("rhythm.today.tryAgain"));
    await waitFor(() =>
      expect(mockCall.mock.calls.some(([o]: any) => String(o?.query).includes("RunActionGathering"))).toBe(true)
    );
  });
});

describe("Today — the handle (W27)", () => {
  // verify SR2: a row alone in its group has neither Move up nor Move down, so
  // its handle opens nothing; it mustn't announce a menu or report one open.
  it("a row alone in its group: the handle announces no menu and a tap opens none", async () => {
    dayListResult = [
      { action: action("a1", "Gym", { startTimeOfDay: "09:00" }), crossed: false, overlaps: false },
      { action: action("a2", "Stretch"), crossed: false, overlaps: false },
      { action: action("a3", "Read"), crossed: false, overlaps: false },
    ];
    render(<TodayPage />);
    await waitFor(() => expect(screen.getByText("Gym")).not.toBeNull());
    const handles = screen.getAllByLabelText(/rhythm\.today\.orderHandle/);
    const gym = handles[0];
    expect(gym.getAttribute("aria-haspopup")).toBeNull();
    fireEvent.click(gym);
    expect(gym.getAttribute("aria-expanded")).not.toBe("true");
    // A row with a neighbour still announces and opens its menu.
    const stretch = handles[1];
    expect(stretch.getAttribute("aria-haspopup")).toBe("menu");
    fireEvent.click(stretch);
    await waitFor(() => expect(stretch.getAttribute("aria-expanded")).toBe("true"));
  });
});

describe("Today — a failed order (spec §2.3 #27, W29)", () => {
  const titles = () => screen.getAllByTestId("today-row").map((r) => within(r).getByText(/^(Stretch|Read)$/).textContent);

  it("puts the order back and says Not saved.; Try again sends the same order", async () => {
    dayListResult = [
      { action: action("a1", "Stretch"), crossed: false, overlaps: false },
      { action: action("a2", "Read"), crossed: false, overlaps: false },
    ];
    orderDayShouldFail = true;
    render(<TodayPage />);
    await waitFor(() => expect(screen.getByText("Stretch")).not.toBeNull());
    fireEvent.click(screen.getAllByLabelText(/rhythm\.today\.orderHandle/)[0]);
    fireEvent.click(await screen.findByRole("menuitem", { name: "rhythm.today.moveDown" }));
    await screen.findByText("rhythm.notSaved.message");
    expect(titles()).toEqual(["Stretch", "Read"]);
    const sent = () => mockCall.mock.calls.filter(([o]: any) => String(o?.query).includes("OrderDay"));
    expect(sent()[0][0].variables).toEqual({ dateKey: expect.any(String), actionIds: ["a2", "a1"] });

    orderDayShouldFail = false;
    fireEvent.click(screen.getByRole("button", { name: "rhythm.notSaved.tryAgain" }));
    await waitFor(() => expect(screen.queryByText("rhythm.notSaved.message")).toBeNull());
    expect(sent()).toHaveLength(2);
    expect(sent()[1][0].variables.actionIds).toEqual(["a2", "a1"]);
    expect(titles()).toEqual(["Read", "Stretch"]);
  });
});
