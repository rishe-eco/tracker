import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import FocusPage from "~/components/focus/FocusPage";
import UndoToast from "~/components/focus/UndoToast";
import { toLocalDateString, addDaysToDateKey, parseDateOnly } from "~/utils/dateUtils";

// Dates are built relative to the real today so the page's own
// `toLocalDateString(new Date())` lines up with the fixtures.
const TODAY = toLocalDateString(new Date());
const day = (n: number) => addDaysToDateKey(TODAY, n);

let overview: any = { lookback: null, active: null, upcoming: null };
let ranges: any[] = [];
let pickerProjects: any[] = [];
let failSetCrossed: "never" | "all" | "uncross" = "never";

const mockCall = vi.fn(async (opts?: any) => {
  const q = String(opts?.query ?? "");
  if (q.includes("GetFocusOverview")) return { focusOverview: overview };
  if (q.includes("GetFocusPeriodRanges")) return { focusPeriodRanges: ranges };
  if (q.includes("GetFocusPickerProjects")) return { projects: pickerProjects };
  if (q.includes("CreateFocusPeriod")) return { createFocusPeriod: { id: "new" } };
  if (q.includes("UpdateFocusPeriod")) return { updateFocusPeriod: { id: "f1" } };
  // Like the server, SetCrossed changes what the next overview returns — it
  // never touches `done` (toggleAction is gone, SR1).
  if (q.includes("SetCrossed")) {
    if (failSetCrossed === "all" || (failSetCrossed === "uncross" && opts.variables.crossed === false)) return null;
    for (const p of overview.active?.projects ?? []) {
      for (const a of p.actions) if (a.id === opts.variables.id) a.crossedPending = opts.variables.crossed;
    }
    return { setCrossed: { action: { id: opts.variables.id, crossedPending: opts.variables.crossed }, moved: false } };
  }
  if (q.includes("UpdateAction")) return { updateAction: { id: opts.variables.id } };
  if (q.includes("AddAction")) return { addAction: { id: "new-action" } };
  return {};
});

const callsTo = (name: string) => mockCall.mock.calls.filter((c) => String(c[0]?.query).includes(name));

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

vi.mock("~/components/ui/confirm-dialog", () => ({
  ConfirmDialog: ({ open, onConfirm, confirmLabel }: any) =>
    open ? <button onClick={() => onConfirm()}>{confirmLabel}</button> : null,
}));
// The real grid is a month of buttons; one button that picks a fixed day is enough here.
vi.mock("~/components/ui/date-picker-grid", () => ({
  DatePickerGrid: ({ onSelect }: any) => (
    <button
      type="button"
      data-testid="pick-day"
      onClick={() => onSelect(parseDateOnly(addDaysToDateKey(toLocalDateString(new Date()), 3)))}
    >
      pick
    </button>
  ),
}));
vi.mock("~/components/ui/date-field", () => ({
  DateField: ({ id, value, onChange, min }: any) => (
    <input id={id} type="date" value={value} min={min} onChange={(e) => onChange?.({ target: { value: e.target.value } })} />
  ),
}));

function project(id: string, title: string, actions: any[], extra: any = {}) {
  return { id, title, startDate: null, endDate: null, actions, goal: null, milestone: null, ...extra };
}

function period(extra: any = {}) {
  return {
    id: "f1",
    title: "Autumn push",
    startDate: day(-15),
    endDate: day(11),
    lookbackAnswer: null,
    lookbackSeenAt: null,
    projects: [],
    ...extra,
  };
}

beforeEach(() => {
  mockCall.mockClear();
  overview = { lookback: null, active: null, upcoming: null };
  ranges = [];
  pickerProjects = [];
  failSetCrossed = "never";
});

describe("FocusPage — states (spec §4.1)", () => {
  it("shows the intro and the start form when there's no period (AC-7)", async () => {
    render(<FocusPage />);
    await waitFor(() => expect(screen.getByText("focus.emptyIntro")).not.toBeNull());
    expect(screen.getByText("focus.startPeriod")).not.toBeNull();
    expect(mockCall.mock.calls[0][0].variables).toEqual({ dateKey: TODAY });
  });

  it("shows an active period's header with days left counting today, and its cards (AC-8)", async () => {
    overview.active = period({ projects: [project("p1", "Beta launch", [{ id: "a1", title: "Fix login", done: false }])] });
    render(<FocusPage />);
    await waitFor(() => expect(screen.getByText("Autumn push")).not.toBeNull());
    expect(screen.getByTestId("focus-when").textContent).toContain('focus.daysLeft {"count":12}');
    expect(screen.getByText("Beta launch")).not.toBeNull();
    expect(screen.getByText("Fix login")).not.toBeNull();
  });

  it("shows an upcoming period with 'starts in' when nothing is active (AC-9)", async () => {
    overview.upcoming = period({ startDate: day(3), endDate: day(20) });
    render(<FocusPage />);
    await waitFor(() => expect(screen.getByText("Autumn push")).not.toBeNull());
    expect(screen.getByTestId("focus-when").textContent).toContain('focus.startsIn {"count":3}');
  });
});

describe("FocusProjectCard states (spec §4.3)", () => {
  it("shows Done, No actions yet, and No next actions (AC-12, AC-13, plan D-7)", async () => {
    overview.active = period({
      projects: [
        project("done", "Reading list", [{ id: "x", title: "Read", done: true }]),
        project("empty", "Balcony plan", []),
        project("disposed", "Tax return", [
          { id: "y", title: "Collect", done: true },
          { id: "z", title: "Someday", done: false, actionFate: "Backlog" },
        ]),
      ],
    });
    render(<FocusPage />);
    await waitFor(() => expect(screen.getByText("Reading list")).not.toBeNull());
    expect(screen.getByText("focus.done")).not.toBeNull();
    expect(screen.getByText("focus.noActionsYet")).not.toBeNull();
    expect(screen.getByText("focus.noNextActions")).not.toBeNull();
  });

  it("lists at most 3 next actions and links the rest (AC-14)", async () => {
    const actions = ["a", "b", "c", "d", "e"].map((id, i) => ({
      id,
      title: `Action ${id}`,
      done: false,
      createdAt: `2026-01-0${i + 1}T00:00:00.000Z`,
    }));
    overview.active = period({ projects: [project("p1", "Beta launch", actions)] });
    render(<FocusPage />);
    await waitFor(() => expect(screen.getByText("Action a")).not.toBeNull());
    expect(screen.queryByText("Action d")).toBeNull();
    expect(screen.getByText('focus.more {"count":2}')).not.toBeNull();
    expect(screen.getByText('focus.actionsDone {"done":0,"total":5}')).not.toBeNull();
  });

  it("gives a milestone project its goal through the milestone (AC-32)", async () => {
    overview.active = period({
      projects: [
        project("p1", "Beta launch", [], {
          milestone: { id: "m1", title: "Beta with 5 users", goal: { id: "g1", title: "Ship Tracker v1" } },
        }),
      ],
    });
    render(<FocusPage />);
    await waitFor(() => expect(screen.getByText("Ship Tracker v1 › Beta with 5 users")).not.toBeNull());
  });
});

describe("FocusPeriodForm (spec §4.4, plan PD-8)", () => {
  it("names the overlapping period and blocks saving (AC-2, W8)", async () => {
    ranges = [{ id: "f9", title: "Winter base", startDate: day(10), endDate: day(40) }];
    render(<FocusPage />);
    await waitFor(() => expect(screen.getByText("focus.startPeriod")).not.toBeNull());
    fireEvent.change(screen.getByPlaceholderText("focus.namePlaceholder"), { target: { value: "Push" } });
    fireEvent.change(document.getElementById("focus-end")!, { target: { value: day(15) } });
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain('"title":"Winter base"'));
    expect((screen.getByText("focus.startPeriod") as HTMLButtonElement).closest("button")!.disabled).toBe(true);
  });

  it("groups the picker by work scheduled in the dates, hides finished projects, and creates the period (AC-33)", async () => {
    pickerProjects = [
      project("in", "Beta launch", [{ id: "a", title: "x", done: false, tbd: `${day(2)}T00:00:00.000Z` }]),
      project("out", "Tax return", []),
      project("fin", "Reading list", [{ id: "b", title: "y", done: true }]),
    ];
    render(<FocusPage />);
    await waitFor(() => expect(screen.getByText("Beta launch")).not.toBeNull());
    fireEvent.change(document.getElementById("focus-end")!, { target: { value: day(10) } });
    await waitFor(() => expect(screen.getByText("focus.scheduledInDates")).not.toBeNull());
    expect(screen.queryByText("Reading list")).toBeNull();

    fireEvent.change(screen.getByPlaceholderText("focus.namePlaceholder"), { target: { value: "  Push  " } });
    fireEvent.click(screen.getByText("Beta launch").closest("label")!.querySelector("button")!);
    fireEvent.click(screen.getByText("focus.startPeriod"));
    await waitFor(() => expect(mockCall.mock.calls.some((c) => String(c[0]?.query).includes("CreateFocusPeriod"))).toBe(true));
    const create = mockCall.mock.calls.find((c) => String(c[0]?.query).includes("CreateFocusPeriod"))!;
    expect(create[0].variables.input).toEqual({ title: "Push", startDate: TODAY, endDate: day(10), projectIds: ["in"] });
  });
});

const dayText = (n: number) => `${day(n)}T00:00:00.000Z`;

/** Opens the row's More menu and picks Date and time: the reschedule popover (feedback item 1). */
const openDateTime = (title: string) => {
  fireEvent.click(screen.getByRole("button", { name: `rhythm.row.moreLabel {"title":"${title}"}` }));
  fireEvent.click(screen.getByRole("menuitem", { name: "rhythm.row.dateTime" }));
};

/** The row's cross-out control, by its aria-label (the mocked t() embeds key + opts). */
const crossControlOf = (title: string) =>
  screen.getByRole("button", { name: `rhythm.crossOut.cross {"title":"${title}"}` });

describe("Row actions (spec §4.4)", () => {
  const four = () => [
    { id: "a1", title: "Fix login", done: false, tbd: dayText(1), estimatedTimeMinutes: 20 },
    { id: "a2", title: "Draft invite", done: false, createdAt: "2026-01-01T00:00:00.000Z" },
    { id: "a3", title: "Pick users", done: false, createdAt: "2026-01-02T00:00:00.000Z" },
    { id: "a4", title: "Write FAQ", done: false, createdAt: "2026-01-03T00:00:00.000Z" },
  ];
  const activeWith = (projects: any[]) => {
    overview.active = period({ projects });
  };

  it("the title crosses, the day is text, and More's Date and time only opens the popover (AC-16, feedback item 1)", async () => {
    activeWith([project("p1", "Beta launch", four())]);
    render(<FocusPage />);
    await waitFor(() => expect(screen.getByText("Fix login")).not.toBeNull());
    expect(crossControlOf("Fix login").closest("a")).toBeNull();
    expect(crossControlOf("Fix login")).toHaveTextContent("Fix login");
    expect(screen.queryByRole("checkbox")).toBeNull();
    const row = screen.getByText("Draft invite").closest("li")!;
    expect(within(row).getByTestId("focus-row-day").tagName).toBe("SPAN");
    openDateTime("Draft invite");
    expect(screen.getByTestId("focus-reschedule-a2")).not.toBeNull();
    expect(callsTo("mutation")).toHaveLength(0);
  });

  it("crosses through SetCrossed, keeps the row and progress, shows Undo, and Undo uncrosses (AC-17, AC-75)", async () => {
    activeWith([project("p1", "Beta launch", four())]);
    render(<FocusPage />);
    await waitFor(() => expect(screen.getByText("Fix login")).not.toBeNull());
    expect(screen.getByText('focus.actionsDone {"done":0,"total":4}')).not.toBeNull();

    fireEvent.click(crossControlOf("Fix login"));
    await waitFor(() => expect(callsTo("SetCrossed")).toHaveLength(1));
    expect(callsTo("SetCrossed")[0][0].variables).toEqual({ id: "a1", todayKey: TODAY, crossed: true });
    // The row stays — crossing never touches `done`, so Focus's progress doesn't move.
    expect(screen.getByText("Fix login")).not.toBeNull();
    expect(screen.getByText('focus.actionsDone {"done":0,"total":4}')).not.toBeNull();
    expect(callsTo("GetFocusOverview")).toHaveLength(2);
    expect(screen.getByTestId("focus-undo-toast").textContent).toContain("Fix login");

    fireEvent.click(screen.getByText("focus.undo"));
    await waitFor(() => expect(callsTo("SetCrossed")).toHaveLength(2));
    expect(callsTo("SetCrossed")[1][0].variables).toEqual({ id: "a1", todayKey: TODAY, crossed: false });
    expect(screen.queryByTestId("focus-undo-toast")).toBeNull();
  });

  // Re-review item 5: a failed save leaves the row as the person set it, with
  // "Not saved." under it, and a failed Undo says so instead of vanishing.
  it("a failed cross stays crossed with Not saved. under it (re-review item 5)", async () => {
    activeWith([project("p1", "Beta launch", four())]);
    failSetCrossed = "all";
    render(<FocusPage />);
    await waitFor(() => expect(screen.getByText("Fix login")).not.toBeNull());
    fireEvent.click(crossControlOf("Fix login"));
    await waitFor(() => expect(screen.getByText("rhythm.notSaved.message")).not.toBeNull());
    expect(
      screen.getByRole("button", { name: 'rhythm.crossOut.uncross {"title":"Fix login"}' }).getAttribute("aria-pressed")
    ).toBe("true");
    expect(screen.queryByTestId("focus-undo-toast")).toBeNull();
  });

  it("a failed Undo shows Not saved. instead of ignoring the null result (re-review item 5)", async () => {
    activeWith([project("p1", "Beta launch", four())]);
    render(<FocusPage />);
    await waitFor(() => expect(screen.getByText("Fix login")).not.toBeNull());
    fireEvent.click(crossControlOf("Fix login"));
    await waitFor(() => expect(screen.getByTestId("focus-undo-toast")).not.toBeNull());
    failSetCrossed = "uncross";
    fireEvent.click(screen.getByText("focus.undo"));
    await waitFor(() => expect(screen.getByText("rhythm.notSaved.message")).not.toBeNull());
    failSetCrossed = "never";
    fireEvent.click(screen.getByText("rhythm.notSaved.tryAgain"));
    await waitFor(() => expect(screen.queryByText("rhythm.notSaved.message")).toBeNull());
    expect(callsTo("SetCrossed").filter((c) => c[0].variables.crossed === false)).toHaveLength(2);
  });

  it("a second crossing replaces the toast and leaves the first crossed (PD-7)", async () => {
    activeWith([project("p1", "Beta launch", four())]);
    render(<FocusPage />);
    await waitFor(() => expect(screen.getByText("Fix login")).not.toBeNull());
    fireEvent.click(crossControlOf("Fix login"));
    await waitFor(() => expect(screen.getByTestId("focus-undo-toast").textContent).toContain("Fix login"));
    fireEvent.click(crossControlOf("Draft invite"));
    await waitFor(() => expect(screen.getByTestId("focus-undo-toast").textContent).toContain("Draft invite"));
    expect(screen.getAllByTestId("focus-undo-toast")).toHaveLength(1);
    expect(screen.getByTestId("focus-undo-toast").textContent).not.toContain("Fix login");
    expect(screen.getByText("Fix login")).not.toBeNull(); // its own row is unaffected
  });

  it("the toast expires on its own", async () => {
    const onExpire = vi.fn();
    render(<UndoToast title="x" onUndo={() => {}} onExpire={onExpire} durationMs={20} />);
    await waitFor(() => expect(onExpire).toHaveBeenCalledTimes(1));
  });

  // Session rhythm AC-26 supersedes Focus Periods' AC-18: a day no longer needs minutes.
  it("offers optional minutes when the action has no estimate: a day alone saves, typed minutes must be valid (AC-26)", async () => {
    activeWith([project("p1", "Beta launch", four())]);
    render(<FocusPage />);
    await waitFor(() => expect(screen.getByText("Draft invite")).not.toBeNull());
    openDateTime("Draft invite");

    const popover = within(screen.getByTestId("focus-reschedule-a2"));
    const save = () => popover.getByText("focus.save").closest("button")!;
    const minutesInput = () => screen.getByTestId("focus-reschedule-a2").querySelector<HTMLInputElement>('input[type="number"]');
    expect(save().disabled).toBe(true); // nothing changed yet
    expect(minutesInput()).toBeNull(); // Minutes appears once a day is picked

    fireEvent.click(popover.getByTestId("pick-day"));
    expect(minutesInput()).not.toBeNull();
    expect(save().disabled).toBe(false); // empty minutes are fine
    for (const bad of ["1.5", "-5", "1441"]) {
      fireEvent.change(minutesInput()!, { target: { value: bad } });
      expect(save().disabled).toBe(true);
    }
    fireEvent.change(minutesInput()!, { target: { value: "" } });
    fireEvent.click(save());
    await waitFor(() => expect(callsTo("UpdateAction")).toHaveLength(1));
    expect(callsTo("UpdateAction")[0][0].variables).toEqual({ id: "a2", tbd: day(3) });
    await waitFor(() => expect(callsTo("GetFocusOverview")).toHaveLength(2));
  });

  it("sends typed minutes with the day", async () => {
    activeWith([project("p1", "Beta launch", four())]);
    render(<FocusPage />);
    await waitFor(() => expect(screen.getByText("Draft invite")).not.toBeNull());
    openDateTime("Draft invite");
    const popover = within(screen.getByTestId("focus-reschedule-a2"));
    fireEvent.click(popover.getByTestId("pick-day"));
    fireEvent.change(screen.getByTestId("focus-reschedule-a2").querySelector('input[type="number"]')!, { target: { value: "30" } });
    fireEvent.click(popover.getByText("focus.save").closest("button")!);
    await waitFor(() => expect(callsTo("UpdateAction")).toHaveLength(1));
    expect(callsTo("UpdateAction")[0][0].variables).toEqual({ id: "a2", tbd: day(3), estimatedTimeMinutes: 30 });
  });

  it("sends an optional time with any day, and a time alone is a change (feedback item 6)", async () => {
    activeWith([project("p1", "Beta launch", four())]);
    render(<FocusPage />);
    await waitFor(() => expect(screen.getByText("Fix login")).not.toBeNull());
    openDateTime("Fix login");
    const popover = within(screen.getByTestId("focus-reschedule-a1"));
    const save = () => popover.getByText("focus.save").closest("button")!;
    expect(save().disabled).toBe(true);
    fireEvent.change(popover.getByLabelText("focus.timeOptional"), { target: { value: "14:30" } });
    expect(save().disabled).toBe(false);
    fireEvent.click(save());
    await waitFor(() => expect(callsTo("UpdateAction")).toHaveLength(1));
    expect(callsTo("UpdateAction")[0][0].variables).toEqual({ id: "a1", tbd: day(1), estimatedTimeMinutes: 20, startTimeOfDay: "14:30" });
  });

  it("sends the existing estimate with the day, and Clear day sends tbd null (AC-18)", async () => {
    activeWith([project("p1", "Beta launch", four())]);
    render(<FocusPage />);
    await waitFor(() => expect(screen.getByText("Fix login")).not.toBeNull());
    openDateTime("Fix login");
    expect(screen.getByTestId("focus-reschedule-a1").querySelector('input[type="number"]')).toBeNull(); // no minutes asked
    fireEvent.click(screen.getByTestId("pick-day"));
    fireEvent.click(screen.getByText("focus.save"));
    await waitFor(() => expect(callsTo("UpdateAction")).toHaveLength(1));
    expect(callsTo("UpdateAction")[0][0].variables).toEqual({ id: "a1", tbd: day(3), estimatedTimeMinutes: 20 });

    // The popover closes on save; reopen it and clear the day.
    await waitFor(() => expect(screen.queryByTestId("focus-reschedule-a1")).toBeNull());
    openDateTime("Fix login");
    fireEvent.click(screen.getByText("focus.clearDay"));
    await waitFor(() => expect(callsTo("UpdateAction")).toHaveLength(2));
    expect(callsTo("UpdateAction")[1][0].variables).toEqual({ id: "a1", tbd: null });
  });

  it("adds an action under the card's project; a day's minutes are optional but must be valid (AC-19, AC-26)", async () => {
    activeWith([project("p1", "Beta launch", four()), project("p2", "Training", [])]);
    render(<FocusPage />);
    await waitFor(() => expect(screen.getByText("Training")).not.toBeNull());
    const card = within(screen.getByTestId("focus-card-p2"));
    fireEvent.click(card.getByText("focus.addAction"));

    const add = () => card.getByText("focus.add").closest("button")!;
    expect(add().disabled).toBe(true);
    fireEvent.change(card.getByPlaceholderText("focus.newActionPlaceholder"), { target: { value: "  Buy shoes " } });
    expect(add().disabled).toBe(false);
    expect(document.getElementById("focus-add-minutes-p2")).toBeNull();

    fireEvent.change(document.getElementById("focus-add-day-p2")!, { target: { value: day(2) } });
    const minutes = document.getElementById("focus-add-minutes-p2") as HTMLInputElement;
    expect(minutes).not.toBeNull();
    expect(add().disabled).toBe(false); // minutes are optional (AC-26)
    fireEvent.change(minutes, { target: { value: "1441" } });
    expect(add().disabled).toBe(true);
    fireEvent.change(minutes, { target: { value: "45" } });
    fireEvent.click(add());
    await waitFor(() => expect(callsTo("AddAction")).toHaveLength(1));
    expect(callsTo("AddAction")[0][0].variables).toEqual({
      title: "Buy shoes",
      projectId: "p2",
      tbd: day(2),
      estimatedTimeMinutes: 45,
    });
    await waitFor(() => expect(callsTo("GetFocusOverview")).toHaveLength(2));
    expect(card.queryByText("focus.add")).toBeNull(); // the form closed
  });

  it("adds without a day: no tbd, no minutes (AC-19)", async () => {
    activeWith([project("p1", "Beta launch", four())]);
    render(<FocusPage />);
    await waitFor(() => expect(screen.getByText("Fix login")).not.toBeNull());
    fireEvent.click(screen.getByText("focus.addAction"));
    fireEvent.change(screen.getByPlaceholderText("focus.newActionPlaceholder"), { target: { value: "Call Sam" } });
    fireEvent.click(screen.getByText("focus.add"));
    await waitFor(() => expect(callsTo("AddAction")).toHaveLength(1));
    expect(callsTo("AddAction")[0][0].variables).toEqual({ title: "Call Sam", projectId: "p1" });
  });

  it("removes a project from the period with the other ids, after one confirmation (AC-21)", async () => {
    activeWith([project("p1", "Beta launch", four()), project("p2", "Training", [])]);
    render(<FocusPage />);
    await waitFor(() => expect(screen.getByText("Training")).not.toBeNull());
    const card = within(screen.getByTestId("focus-card-p1"));
    expect(card.queryByText("focus.removeFromPeriod")).toBeNull(); // closed until opened
    fireEvent.click(card.getByLabelText("focus.cardMenu"));
    expect(card.getByText("focus.openProject").closest("a")!.getAttribute("href")).toBe("/activities/project/p1");
    fireEvent.click(card.getByText("focus.removeFromPeriod"));
    expect(callsTo("UpdateFocusPeriod")).toHaveLength(0); // asks first
    fireEvent.click(screen.getByText("focus.remove"));
    await waitFor(() => expect(callsTo("UpdateFocusPeriod")).toHaveLength(1));
    expect(callsTo("UpdateFocusPeriod")[0][0].variables).toEqual({
      id: "f1",
      input: { title: "Autumn push", startDate: day(-15), endDate: day(11), projectIds: ["p2"] },
    });
    await waitFor(() => expect(callsTo("GetFocusOverview")).toHaveLength(2));
  });
});
