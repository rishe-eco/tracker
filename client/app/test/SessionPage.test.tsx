/**
 * The session page's look-back (build plan §5 SR6): the answers, the gap card,
 * "Don't ask", and the failures that keep the step (S13). Thin by design: the
 * rules (what an answer sets, what a gap stores) are the API's and are tested
 * there (SR4); this file proves what the screen asks for and what it keeps
 * when a save fails.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, fireEvent, within } from "@testing-library/react";
import SessionPage from "~/components/session/SessionPage";

// T0 = 2026-12-01: the page's day is fixed, never today's date.
const T0 = "2026-12-01";

let view: any;
let lookAhead: any;
const nav = vi.hoisted(() => vi.fn());
let failing: Set<string>;
let spacing: number;
let loadFails: boolean;

const mockCall = vi.fn(async (opts?: any) => {
  const q = String(opts?.query ?? "");
  const name = /(?:mutation|query)\s+(\w+)/.exec(q)?.[1] ?? "";
  if (failing.has(name)) return null;
  if (name === "StartSession") return loadFails ? null : { startSession: view };
  if (name === "GetRhythmSession") return { rhythmSession: view };
  if (name === "GetRhythmStatus") {
    return { rhythmStatus: { state: "inProgress", switchDateKey: "2026-11-27", spacingDays: spacing, nextDueKey: null, inProgressSessionId: view?.id } };
  }
  if (name === "AnswerItem") {
    // What the API stores: the answer, its follow-up, and a move's day.
    const v = opts.variables;
    view = {
      ...view,
      days: view.days.map((d: any) => ({
        ...d,
        items: d.items.map((i: any) =>
          i.action.id === v.actionId && d.dateKey === v.dateKey
            ? {
                ...i,
                answer: v.answer,
                followUp: v.followUp,
                prefilled: false,
                action: { ...i.action, tbd: v.moveToKey ? `${v.moveToKey}T00:00:00.000Z` : i.action.tbd },
              }
            : i
        ),
      })),
    };
    return { answerItem: true };
  }
  if (name === "GetRhythmLookAhead") return { rhythmLookAhead: lookAhead };
  if (name === "RunActionGathering") return { runActionGathering: { dateKeysProcessed: [], actionsCreated: 0 } };
  if (name === "GetTimeThemesForDate") return { timeThemesForDate: [] };
  if (name === "CompleteLookAhead") {
    view = { ...view, step: "finish" };
    return { completeLookAhead: true };
  }
  if (name === "CompleteLookBack") {
    view = { ...view, lookBackFinishedAt: "2026-12-01T10:00:00.000Z", step: "lookAhead" };
    return { completeLookBack: true };
  }
  if (name === "SetGapChoice") {
    view = { ...view, gapChoice: opts.variables.choice };
    return { setGapChoice: true };
  }
  return { [name.charAt(0).toLowerCase() + name.slice(1)]: true };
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
  useNavigate: () => nav,
  Link: ({ to, children, className }: any) => (
    <a href={typeof to === "string" ? to : "#"} className={className}>
      {children}
    </a>
  ),
}));

function item(id: string, title: string, extra: any = {}) {
  return {
    answer: null,
    followUp: null,
    prefilled: false,
    crossed: false,
    action: { id, title, tbd: null, forDate: null, startTimeOfDay: null },
    ...extra,
  };
}

function baseView(days: any[], extra: any = {}) {
  return {
    id: "s1",
    dateKey: T0,
    step: "lookBack",
    lookBackFromKey: "2026-11-28",
    lookBackToKey: "2026-11-30",
    gap: null,
    gapChoice: null,
    lookBackStartedAt: "2026-12-01T09:00:00.000Z",
    lookBackFinishedAt: null,
    days,
    ...extra,
  };
}

function laItem(id: string, title: string, extra: any = {}) {
  return {
    action: { id, title, startTimeOfDay: null, estimatedTimeMinutes: null, isGathered: false, sourceType: null, actionFate: null, reviewSetting: "ask", project: null, ...extra },
    crossed: false,
    overlaps: false,
  };
}

/** Today (T0) to the day before the next date, 2026-12-04; nothing offered beside the days. */
function baseLookAhead(extra: any = {}) {
  return {
    sessionId: "s1",
    nextDateKey: "2026-12-04",
    days: [
      { dateKey: "2026-12-01", items: [] },
      { dateKey: "2026-12-02", items: [] },
      { dateKey: "2026-12-03", items: [] },
    ],
    noDate: [],
    fromBefore: null,
    fromGap: null,
    whenTime: null,
    place: null,
    ...extra,
  };
}

const calls = (name: string) => mockCall.mock.calls.filter(([o]) => String(o?.query).includes(`${name}(`));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 1, 10, 0, 0));
  mockCall.mockClear();
  failing = new Set();
  spacing = 3;
  loadFails = false;
  view = baseView([]);
  lookAhead = baseLookAhead();
  nav.mockClear();
});
afterEach(() => vi.useRealTimers());

describe("SessionPage: opening", () => {
  it("starts the session with the client's day and draws the header with a way back to Today", async () => {
    view = baseView([{ dateKey: "2026-11-30", items: [item("a1", "Review draft")] }]);
    render(<SessionPage />);
    await screen.findByText("Review draft");
    expect(calls("startSession")[0][0].variables).toEqual({ todayKey: T0 });
    expect(screen.getByRole("link", { name: /rhythm\.session\.backToToday/ })).toHaveAttribute("href", "/today");
    expect(screen.getByText("rhythm.session.savedAsYouGo")).toBeInTheDocument();
    expect(screen.getByText("rhythm.session.steps.whenWhere")).toBeInTheDocument();
  });

  it('a failed load is "The session didn\'t load." with Try again, and the header stays (W28)', async () => {
    loadFails = true;
    render(<SessionPage />);
    await screen.findByText("rhythm.session.loadError");
    expect(screen.getByRole("link", { name: /rhythm\.session\.backToToday/ })).toBeInTheDocument();
    loadFails = false;
    view = baseView([{ dateKey: "2026-11-30", items: [item("a1", "Review draft")] }]);
    fireEvent.click(screen.getByRole("button", { name: "rhythm.session.tryAgain" }));
    await screen.findByText("Review draft");
  });

  it('nothing to ask about says so with Continue (W19)', async () => {
    render(<SessionPage />);
    await screen.findByText("rhythm.session.empty");
    expect(screen.getByRole("button", { name: "rhythm.session.continue" })).toBeInTheDocument();
  });
});

describe("SessionPage: the answers (AC-33, AC-34, AC-65, W15, W17)", () => {
  beforeEach(() => {
    view = baseView([
      {
        dateKey: "2026-11-30",
        items: [
          item("c1", "Call the plumber", { crossed: true, prefilled: true, answer: "happened" }),
          item("a1", "Review draft"),
        ],
      },
    ]);
  });

  it("an unanswered row has four answers, none selected; a pre-filled row isn't a selection", async () => {
    render(<SessionPage />);
    const row = (await screen.findByText("Review draft")).closest("li")!;
    const buttons = within(row).getAllByRole("button", { pressed: false });
    expect(buttons.map((b) => b.textContent)).toEqual(
      expect.arrayContaining([
        "rhythm.session.answer.happened",
        "rhythm.session.answer.partly",
        "rhythm.session.answer.didntHappen",
        "rhythm.session.answer.noLongerMatters",
      ])
    );
    expect(within(row).queryAllByRole("button", { pressed: true })).toHaveLength(0);
    // The crossed row is one line with its pre-filled answer, not opened.
    expect(screen.getByText("Call the plumber").closest("button")).toHaveAttribute("aria-expanded", "false");
  });

  it("partly opens Place the rest with chips from today for the usual spacing, and a pick sends the move", async () => {
    render(<SessionPage />);
    const row = (await screen.findByText("Review draft")).closest("li")!;
    fireEvent.click(within(row).getByRole("button", { name: "rhythm.session.answer.partly" }));
    await screen.findByText("rhythm.session.followUp.placeRest");
    expect(calls("answerItem")[0][0].variables).toMatchObject({
      sessionId: "s1", actionId: "a1", dateKey: "2026-11-30", answer: "partly", followUp: null, todayKey: T0,
    });
    const chips = within(row).getAllByRole("button").filter((b) => /\d/.test(b.textContent ?? ""));
    expect(chips).toHaveLength(3); // spacing 3: today, +1, +2 (the day before the next date)
    fireEvent.click(chips[2]);
    await waitFor(() => expect(calls("answerItem")).toHaveLength(2));
    expect(calls("answerItem")[1][0].variables).toMatchObject({ answer: "partly", followUp: "moved", moveToKey: "2026-12-03" });
  });

  it("a moved row offers an optional time, sent once on leaving the field (feedback item 6)", async () => {
    render(<SessionPage />);
    const row = (await screen.findByText("Review draft")).closest("li")!;
    fireEvent.click(within(row).getByRole("button", { name: "rhythm.session.answer.partly" }));
    await screen.findByText("rhythm.session.followUp.placeRest");
    const timeLabel = `rhythm.session.lookAheadStep.timeLabel {"title":"Review draft"}`;
    expect(within(row).queryByLabelText(timeLabel)).toBeNull(); // no day picked yet
    const chips = within(row).getAllByRole("button").filter((b) => /\d/.test(b.textContent ?? ""));
    fireEvent.click(chips[1]);
    const time = await within(row).findByLabelText(timeLabel);
    fireEvent.change(time, { target: { value: "09:15" } });
    expect(calls("updateAction")).toHaveLength(0); // nothing sent while typing
    fireEvent.blur(time);
    await waitFor(() => expect(calls("updateAction")).toHaveLength(1));
    expect(calls("updateAction")[0][0].variables).toEqual({ id: "a1", startTimeOfDay: "09:15" });
  });

  it("didn't happen offers move, set aside and let go; set aside sends its follow-up", async () => {
    render(<SessionPage />);
    const row = (await screen.findByText("Review draft")).closest("li")!;
    fireEvent.click(within(row).getByRole("button", { name: "rhythm.session.answer.didntHappen" }));
    fireEvent.click(await within(row).findByRole("button", { name: "rhythm.session.followUp.setAside" }));
    await waitFor(() => expect(calls("answerItem")).toHaveLength(2));
    expect(calls("answerItem")[1][0].variables).toMatchObject({ answer: "didntHappen", followUp: "setAside", moveToKey: null });
    expect(within(row).getByRole("button", { name: "rhythm.session.followUp.moveAhead" })).toBeInTheDocument();
    expect(within(row).getByRole("button", { name: "rhythm.session.followUp.letGo" })).toBeInTheDocument();
  });

  it("Confirm these asks for the crossed group; a failed one keeps the step with Not saved. (S13)", async () => {
    failing.add("ConfirmCrossed");
    render(<SessionPage />);
    fireEvent.click(await screen.findByRole("button", { name: "rhythm.session.confirmThese" }));
    await screen.findByText("rhythm.notSaved.message");
    expect(screen.getByText("Review draft")).toBeInTheDocument();
    failing.clear();
    fireEvent.click(screen.getByRole("button", { name: "rhythm.notSaved.tryAgain" }));
    await waitFor(() => expect(screen.queryByText("rhythm.notSaved.message")).toBeNull());
    expect(calls("confirmCrossed")).toHaveLength(2);
  });

  it("a failed answer keeps what was tapped shown, with the row's own Not saved. (J5.9)", async () => {
    failing.add("AnswerItem");
    render(<SessionPage />);
    const row = (await screen.findByText("Review draft")).closest("li")!;
    fireEvent.click(within(row).getByRole("button", { name: "rhythm.session.answer.partly" }));
    await within(row).findByText("rhythm.notSaved.message");
    expect(within(row).getByRole("button", { name: "rhythm.session.answer.partly" })).toHaveAttribute("aria-pressed", "true");
  });
});

describe("SessionPage: the foot (W17, AC-38, S13)", () => {
  beforeEach(() => {
    view = baseView([{ dateKey: "2026-11-30", items: [item("a1", "Review draft")] }]);
  });

  it("Skip the rest completes the step and moves to Look ahead; the header then links back to Look back (W25)", async () => {
    render(<SessionPage />);
    fireEvent.click(await screen.findByRole("button", { name: "rhythm.session.skipRest" }));
    await screen.findByTestId("look-ahead");
    expect(calls("completeLookBack")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "rhythm.session.steps.lookBack" }));
    await screen.findByText("Review draft");
  });

  it("a failed Skip the rest keeps the step with Not saved., and Try again repeats it", async () => {
    failing.add("CompleteLookBack");
    render(<SessionPage />);
    fireEvent.click(await screen.findByRole("button", { name: "rhythm.session.skipRest" }));
    await screen.findByText("rhythm.notSaved.message");
    expect(screen.queryByTestId("look-ahead")).toBeNull();
    expect(screen.getByText("Review draft")).toBeInTheDocument();
    failing.clear();
    fireEvent.click(screen.getByRole("button", { name: "rhythm.notSaved.tryAgain" }));
    await screen.findByTestId("look-ahead");
  });

  it("with every item answered the foot's primary is Look ahead (W17)", async () => {
    view = baseView([{ dateKey: "2026-11-30", items: [item("a1", "Review draft", { answer: "happened" })] }]);
    render(<SessionPage />);
    fireEvent.click(await screen.findByRole("button", { name: "rhythm.session.lookAhead" }));
    await screen.findByTestId("look-ahead");
    expect(screen.queryByRole("button", { name: "rhythm.session.skipRest" })).toBeNull();
  });

  it("a failed Continue in the empty state keeps the step with Not saved.", async () => {
    view = baseView([]);
    failing.add("CompleteLookBack");
    render(<SessionPage />);
    fireEvent.click(await screen.findByRole("button", { name: "rhythm.session.continue" }));
    await screen.findByText("rhythm.notSaved.message");
    expect(screen.getByText("rhythm.session.empty")).toBeInTheDocument();
  });
});

describe("SessionPage: Don't ask (AC-37, W18)", () => {
  it("dims the row, shows the undo toast, and Undo puts it back", async () => {
    view = baseView([{ dateKey: "2026-11-30", items: [item("a1", "Stretch")] }]);
    render(<SessionPage />);
    const row = (await screen.findByText("Stretch")).closest("li")!;
    fireEvent.click(within(row).getByRole("button", { name: "rhythm.session.dontAsk" }));
    await screen.findByTestId("dont-ask-toast");
    expect(calls("setDontAsk")[0][0].variables).toMatchObject({ actionId: "a1", on: true, todayKey: T0 });
    expect(row.className).toMatch(/opacity-50/);
    fireEvent.click(screen.getByRole("button", { name: "rhythm.session.undo" }));
    await waitFor(() => expect(screen.queryByTestId("dont-ask-toast")).toBeNull());
    expect(calls("setDontAsk")[1][0].variables).toMatchObject({ actionId: "a1", on: false });
    expect(row.className).not.toMatch(/opacity-50/);
  });

  it("a failed Don't ask keeps the row with its own Not saved.", async () => {
    view = baseView([{ dateKey: "2026-11-30", items: [item("a1", "Stretch")] }]);
    failing.add("SetDontAsk");
    render(<SessionPage />);
    const row = (await screen.findByText("Stretch")).closest("li")!;
    fireEvent.click(within(row).getByRole("button", { name: "rhythm.session.dontAsk" }));
    await within(row).findByText("rhythm.notSaved.message");
    expect(screen.queryByTestId("dont-ask-toast")).toBeNull();
  });
});

describe("SessionPage: the gap card (AC-49, AC-50, W20)", () => {
  beforeEach(() => {
    view = baseView([{ dateKey: "2026-12-13", items: [item("a1", "Gym")] }], {
      gap: { fromKey: "2026-12-01", toKey: "2026-12-12" },
    });
  });

  it("is a card with two equal buttons and no count", async () => {
    render(<SessionPage />);
    const card = await screen.findByTestId("gap-card");
    expect(within(card).getByRole("button", { name: "rhythm.session.gap.notTracked" })).toBeInTheDocument();
    expect(within(card).getByRole("button", { name: "rhythm.session.gap.fillIn" })).toBeInTheDocument();
    expect(card.textContent).not.toMatch(/\d+\s+(days|items)/);
  });

  it("Not tracked shrinks to a dimmed line with change; change brings the card back", async () => {
    render(<SessionPage />);
    fireEvent.click(await screen.findByRole("button", { name: "rhythm.session.gap.notTracked" }));
    const line = await screen.findByTestId("gap-line");
    expect(calls("setGapChoice")[0][0].variables).toEqual({ sessionId: "s1", choice: "notTracked" });
    fireEvent.click(within(line).getByRole("button", { name: "rhythm.session.change" }));
    await screen.findByTestId("gap-card");
    expect(calls("setGapChoice")[1][0].variables).toEqual({ sessionId: "s1", choice: null });
  });

  it("Fill in removes the card, with no change on it (decision 1)", async () => {
    render(<SessionPage />);
    fireEvent.click(await screen.findByRole("button", { name: "rhythm.session.gap.fillIn" }));
    await waitFor(() => expect(screen.queryByTestId("gap-card")).toBeNull());
    expect(screen.queryByTestId("gap-line")).toBeNull();
  });

  it("a failed choice keeps the card with Not saved.", async () => {
    failing.add("SetGapChoice");
    render(<SessionPage />);
    fireEvent.click(await screen.findByRole("button", { name: "rhythm.session.gap.notTracked" }));
    await screen.findByText("rhythm.notSaved.message");
    expect(screen.getByTestId("gap-card")).toBeInTheDocument();
  });
});

// ── SR7: the look-ahead and When and where ────────────────────────────────

const reachedLookAhead = (extra: any = {}) =>
  baseView([], { dateKey: "2026-11-28", step: "lookAhead", lookBackFinishedAt: "2026-12-01T09:30:00.000Z", ...extra });
const callNames = () => mockCall.mock.calls.map(([o]) => /(?:mutation|query)\s+(\w+)/.exec(String(o?.query))?.[1]);
const rowOf = (title: string) => screen.getByText(title).closest("li") as HTMLElement;
/** The row's More menu (feedback item 1). */
const openMore = (title: string) =>
  fireEvent.click(within(rowOf(title)).getByRole("button", { name: new RegExp(`row\\.moreLabel.*${title}`) }));
/** More → Date and time: the panel under the row with Move to, Later, No date yet and Time. */
const openMenu = (title: string) => {
  openMore(title);
  fireEvent.click(within(rowOf(title)).getByRole("menuitem", { name: "rhythm.row.dateTime" }));
};

describe("SessionPage: the look-ahead opens (decisions 1 and 2)", () => {
  beforeEach(() => {
    view = reachedLookAhead();
  });

  it("gathers to the day before the shown next date with today as the client's day, then reads the view", async () => {
    lookAhead = baseLookAhead({ nextDateKey: "2026-12-05" });
    render(<SessionPage />);
    await screen.findByTestId("look-ahead");
    const names = callNames();
    const first = names.indexOf("GetRhythmLookAhead");
    expect(names.slice(first, first + 3)).toEqual(["GetRhythmLookAhead", "RunActionGathering", "GetRhythmLookAhead"]);
    expect(calls("runActionGathering")[0][0].variables).toEqual({ todayDate: T0, endDate: "2026-12-04" });
    expect(calls("rhythmLookAhead")[0][0].variables).toEqual({ sessionId: "s1", todayKey: T0 });
    expect(screen.getAllByTestId("look-ahead-day")).toHaveLength(3);
  });

  it("when gathering fails the view is read anyway, the days give way to one line with Try again, and the head stays (W28, AC-70)", async () => {
    failing.add("RunActionGathering");
    render(<SessionPage />);
    await screen.findByTestId("look-ahead-days-error");
    expect(screen.queryByTestId("look-ahead-day")).toBeNull();
    expect(within(screen.getByRole("group", { name: "rhythm.session.lookAheadStep.nextDate" })).getAllByRole("button")).toHaveLength(6);
    failing.clear();
    fireEvent.click(within(screen.getByTestId("look-ahead-days-error")).getByRole("button", { name: "rhythm.session.tryAgain" }));
    await waitFor(() => expect(screen.getAllByTestId("look-ahead-day")).toHaveLength(3));
  });

  it("a failed read is one line with Try again in place of the step", async () => {
    failing.add("GetRhythmLookAhead");
    render(<SessionPage />);
    await screen.findByTestId("look-ahead-error");
    failing.clear();
    fireEvent.click(screen.getByRole("button", { name: "rhythm.session.tryAgain" }));
    await screen.findByTestId("look-ahead");
  });

  it("the view is read fresh each time the step is shown, including after Look back", async () => {
    render(<SessionPage />);
    await screen.findByTestId("look-ahead");
    const before = calls("rhythmLookAhead").length;
    fireEvent.click(screen.getByRole("button", { name: "rhythm.session.steps.lookBack" }));
    fireEvent.click(await screen.findByRole("button", { name: "rhythm.session.lookAhead" }));
    await screen.findByTestId("look-ahead");
    await waitFor(() => expect(calls("rhythmLookAhead").length).toBe(before + 2));
    expect(calls("runActionGathering")).toHaveLength(2);
  });

  it("marks each offered block shown on render, and only an offered one (PD-14)", async () => {
    lookAhead = baseLookAhead({ fromBefore: [{ id: "b1", title: "Sort tax papers" }], fromGap: null });
    render(<SessionPage />);
    await screen.findByText("Sort tax papers");
    await waitFor(() => expect(calls("markShown")).toHaveLength(1));
    expect(calls("markShown")[0][0].variables).toEqual({ sessionId: "s1", block: "fromBefore" });
  });
});

describe("SessionPage: the next date (W22, AC-40, J5.4)", () => {
  beforeEach(() => {
    view = reachedLookAhead();
  });

  it("offers six chips, today+2 to today+7, the pre-fill selected; a pick saves, then reads the days again", async () => {
    render(<SessionPage />);
    await screen.findByTestId("look-ahead");
    const group = screen.getByRole("group", { name: "rhythm.session.lookAheadStep.nextDate" });
    const chips = within(group).getAllByRole("button");
    expect(chips.map((c) => c.textContent)).toEqual(["Thu 3", "Fri 4", "Sat 5", "Sun 6", "Mon 7", "Tue 8"]);
    expect(chips.map((c) => c.getAttribute("aria-pressed"))).toEqual(["false", "true", "false", "false", "false", "false"]);
    const reads = calls("rhythmLookAhead").length;
    fireEvent.click(chips[3]);
    await waitFor(() => expect(calls("setNextDate")).toHaveLength(1));
    expect(calls("setNextDate")[0][0].variables).toEqual({ sessionId: "s1", todayKey: T0, dateKey: "2026-12-06" });
    await waitFor(() => expect(calls("rhythmLookAhead").length).toBe(reads + 1));
  });

  it("a failed pick keeps the chip chosen with Not saved.; Try again repeats it", async () => {
    render(<SessionPage />);
    await screen.findByTestId("look-ahead");
    failing.add("SetNextDate");
    fireEvent.click(screen.getByRole("button", { name: "Sun 6" }));
    await screen.findByText("rhythm.notSaved.message");
    expect(screen.getByRole("button", { name: "Sun 6" })).toHaveAttribute("aria-pressed", "true");
    failing.clear();
    fireEvent.click(screen.getByRole("button", { name: "rhythm.notSaved.tryAgain" }));
    await waitFor(() => expect(screen.queryByText("rhythm.notSaved.message")).toBeNull());
    expect(calls("setNextDate")).toHaveLength(2);
  });
});

describe("SessionPage: the days (W23, W24, W27, AC-43, AC-74)", () => {
  beforeEach(() => {
    view = reachedLookAhead();
    lookAhead = baseLookAhead({
      days: [
        { dateKey: "2026-12-01", items: [laItem("a1", "Stretch"), laItem("a2", "Read")] },
        { dateKey: "2026-12-02", items: [] },
        { dateKey: "2026-12-03", items: [laItem("a3", "Draft the proposal", { startTimeOfDay: "10:00" })] },
      ],
      noDate: [{ id: "n1", title: "Fix bike", startTimeOfDay: null }],
    });
  });

  it("an empty day says Nothing planned.; a row has no cross-out control; today is marked", async () => {
    render(<SessionPage />);
    await screen.findByText("Stretch");
    expect(screen.getByText("rhythm.session.lookAheadStep.nothingPlanned")).toBeInTheDocument();
    expect(within(rowOf("Stretch")).queryByRole("checkbox")).toBeNull();
    expect(within(rowOf("Stretch")).queryByRole("button", { name: /crossOut/ })).toBeNull();
    expect(screen.getAllByTestId("look-ahead-day")[0].textContent).toContain("rhythm.session.lookAheadStep.dayToday");
  });

  it("a day, 'No date yet' and Later… are offered, and a pick sends the move with today as the client's day", async () => {
    render(<SessionPage />);
    await screen.findByText("Stretch");
    openMenu("Stretch");
    const panel = within(rowOf("Stretch")).getByTestId("look-ahead-row-panel");
    // The other shown days only; Later… and No date yet beside them.
    expect(within(panel).queryByRole("button", { name: "Tue 1" })).toBeNull();
    expect(within(panel).getByRole("button", { name: "rhythm.session.lookAheadStep.later" })).toBeInTheDocument();
    fireEvent.click(within(panel).getByRole("button", { name: "Wed 2" }));
    await waitFor(() => expect(calls("planItem")).toHaveLength(1));
    expect(calls("planItem")[0][0].variables).toEqual({ sessionId: "s1", actionId: "a1", dateKey: "2026-12-02", todayKey: T0 });
  });

  it("'No date yet' clears the day and keeps the time (the time is not sent)", async () => {
    render(<SessionPage />);
    await screen.findByText("Draft the proposal");
    openMenu("Draft the proposal");
    fireEvent.click(within(rowOf("Draft the proposal")).getByRole("button", { name: "rhythm.session.noDateYet" }));
    await waitFor(() => expect(calls("planItem")).toHaveLength(1));
    const v = calls("planItem")[0][0].variables;
    expect(v.dateKey).toBeNull();
    expect(v).not.toHaveProperty("startTimeOfDay");
  });

  it("a time is sent with the row's own day on leaving the field", async () => {
    render(<SessionPage />);
    await screen.findByText("Draft the proposal");
    openMenu("Draft the proposal");
    const time = within(rowOf("Draft the proposal")).getByLabelText(/timeLabel/) as HTMLInputElement;
    fireEvent.change(time, { target: { value: "11:30" } });
    fireEvent.blur(time);
    await waitFor(() => expect(calls("planItem")).toHaveLength(1));
    expect(calls("planItem")[0][0].variables).toEqual({
      sessionId: "s1", actionId: "a3", dateKey: "2026-12-03", startTimeOfDay: "11:30", todayKey: T0,
    });
  });

  it("Move down sends the day's group order; a failed one puts the row back with Not saved., and Try again repeats it (§2.3 #27)", async () => {
    render(<SessionPage />);
    await screen.findByText("Stretch");
    failing.add("OrderDay");
    openMore("Stretch");
    fireEvent.click(within(rowOf("Stretch")).getByRole("menuitem", { name: "rhythm.today.moveDown" }));
    await screen.findByText("rhythm.notSaved.message");
    expect(calls("orderDay")[0][0].variables).toEqual({ dateKey: "2026-12-01", actionIds: ["a2", "a1"] });
    const order = () => screen.getAllByTestId("look-ahead-row").slice(0, 2).map((r) => within(r).getByText(/^(Stretch|Read)$/).textContent);
    expect(order()).toEqual(["Stretch", "Read"]);
    failing.clear();
    fireEvent.click(screen.getByRole("button", { name: "rhythm.notSaved.tryAgain" }));
    await waitFor(() => expect(screen.queryByText("rhythm.notSaved.message")).toBeNull());
    expect(order()).toEqual(["Read", "Stretch"]);
  });

  it("Remove sends the removal, the row goes, and Undo in the notice brings it back", async () => {
    render(<SessionPage />);
    await screen.findByText("Stretch");
    openMore("Stretch");
    fireEvent.click(within(rowOf("Stretch")).getByRole("menuitem", { name: "rhythm.session.lookAheadStep.remove" }));
    await waitFor(() => expect(screen.queryByText("Stretch")).toBeNull());
    expect(calls("removeItem")[0][0].variables).toEqual({ sessionId: "s1", actionId: "a1", removed: true });
    const toast = await screen.findByTestId("session-toast");
    expect(toast.textContent).toContain("removedToast");
    fireEvent.click(within(toast).getByRole("button", { name: "rhythm.session.undo" }));
    await screen.findByText("Stretch");
    expect(calls("removeItem")[1][0].variables).toEqual({ sessionId: "s1", actionId: "a1", removed: false });
  });

  it("a failed move keeps the row where it is with its own Not saved. and the chosen day pressed", async () => {
    render(<SessionPage />);
    await screen.findByText("Stretch");
    failing.add("PlanItem");
    openMenu("Stretch");
    fireEvent.click(within(rowOf("Stretch")).getByRole("button", { name: "Wed 2" }));
    await within(rowOf("Stretch")).findByText("rhythm.notSaved.message");
    expect(within(rowOf("Stretch")).getByRole("button", { name: "Wed 2" })).toHaveAttribute("aria-pressed", "true");
    // Every other row still works.
    openMenu("Read");
    expect(within(rowOf("Read")).getByTestId("look-ahead-row-panel")).toBeInTheDocument();
  });

  it("'No date yet' is a closed fold with no count, and Place on… sends the day", async () => {
    render(<SessionPage />);
    const fold = await screen.findByRole("button", { name: "rhythm.session.noDateYet" });
    expect(fold).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("Fix bike")).toBeNull();
    fireEvent.click(fold);
    fireEvent.click(await screen.findByRole("button", { name: "rhythm.session.lookAheadStep.placeOn" }));
    fireEvent.click(screen.getByRole("button", { name: "Tue 1" }));
    await waitFor(() => expect(calls("planItem")).toHaveLength(1));
    expect(calls("planItem")[0][0].variables).toEqual({ sessionId: "s1", actionId: "n1", dateKey: "2026-12-01", todayKey: T0 });
  });
});

describe("SessionPage: 'From before' and 'From the gap' (W37, AC-51, AC-67)", () => {
  beforeEach(() => {
    view = reachedLookAhead();
    lookAhead = baseLookAhead({
      fromBefore: [{ id: "b1", title: "Sort tax papers" }, { id: "b2", title: "Email Sam" }],
      fromGap: [{ id: "g1", title: "Pay invoice" }],
    });
  });

  it("each block lists titles with Keep on… and one Let them all go, no count", async () => {
    render(<SessionPage />);
    const before = await screen.findByTestId("block-fromBefore");
    expect(within(before).getAllByRole("button", { name: "rhythm.session.lookAheadStep.keepOn" })).toHaveLength(2);
    expect(within(before).getByRole("button", { name: "rhythm.session.lookAheadStep.letAllGo" })).toBeInTheDocument();
    expect(screen.getByTestId("block-fromGap")).toBeInTheDocument();
    expect(before.textContent).not.toMatch(/\d/);
  });

  it("Keep on… places one item on a shown day", async () => {
    render(<SessionPage />);
    const before = await screen.findByTestId("block-fromBefore");
    fireEvent.click(within(before).getAllByRole("button", { name: "rhythm.session.lookAheadStep.keepOn" })[0]);
    fireEvent.click(within(before).getByRole("button", { name: "Wed 2" }));
    await waitFor(() => expect(calls("planItem")).toHaveLength(1));
    expect(calls("planItem")[0][0].variables).toEqual({ sessionId: "s1", actionId: "b1", dateKey: "2026-12-02", todayKey: T0 });
  });

  it("Let them all go collapses the block to a dimmed line with an Undo that restores it", async () => {
    render(<SessionPage />);
    const before = await screen.findByTestId("block-fromBefore");
    fireEvent.click(within(before).getByRole("button", { name: "rhythm.session.lookAheadStep.letAllGo" }));
    await screen.findByTestId("block-gone-fromBefore");
    expect(screen.queryByTestId("block-fromBefore")).toBeNull();
    expect(calls("letAllGo")[0][0].variables).toEqual({ sessionId: "s1", block: "fromBefore", actionIds: ["b1", "b2"], undo: false });
    fireEvent.click(within(await screen.findByTestId("session-toast")).getByRole("button", { name: "rhythm.session.undo" }));
    await screen.findByTestId("block-fromBefore");
    expect(calls("letAllGo")[1][0].variables).toMatchObject({ block: "fromBefore", undo: true });
    expect(screen.queryByTestId("block-gone-fromBefore")).toBeNull();
  });

  it("a failed Let them all go keeps the block with Not saved.", async () => {
    failing.add("LetAllGo");
    render(<SessionPage />);
    const block = await screen.findByTestId("block-fromGap");
    fireEvent.click(within(block).getByRole("button", { name: "rhythm.session.lookAheadStep.letAllGo" }));
    await within(block).findByText("rhythm.notSaved.message");
    expect(screen.queryByTestId("block-gone-fromGap")).toBeNull();
  });
});

describe("SessionPage: capture onto a day (W23, AC-73)", () => {
  beforeEach(() => {
    view = reachedLookAhead();
  });

  it("'Add to <day>' opens the capture sheet fixed to that day", async () => {
    render(<SessionPage />);
    await screen.findByTestId("look-ahead");
    fireEvent.click(screen.getAllByRole("button", { name: /lookAheadStep\.addTo/ })[1]);
    await screen.findByTestId("capture-sheet");
    expect(screen.getByTestId("capture-fixed-day")).toBeInTheDocument();
  });

  it("a capture that names a shown day reads the view again; one on a day that isn't shown does not", async () => {
    render(<SessionPage />);
    await screen.findByTestId("look-ahead");
    const reads = () => calls("rhythmLookAhead").length;
    const before = reads();
    window.dispatchEvent(new CustomEvent("tracker:captured", { detail: { dateKey: "2026-12-20" } }));
    await Promise.resolve();
    expect(reads()).toBe(before);
    window.dispatchEvent(new CustomEvent("tracker:captured", { detail: { dateKey: "2026-12-02" } }));
    await waitFor(() => expect(reads()).toBe(before + 1));
  });
});

describe("SessionPage: the foot of the look-ahead (S13, AC-69)", () => {
  beforeEach(() => {
    view = reachedLookAhead();
  });

  it("Continue stores the look-ahead and moves to When and where", async () => {
    render(<SessionPage />);
    fireEvent.click(await screen.findByRole("button", { name: "rhythm.session.continue" }));
    await screen.findByTestId("when-where");
    expect(calls("completeLookAhead")[0][0].variables).toEqual({ sessionId: "s1", todayKey: T0 });
  });

  it("a failed Continue keeps the step with Not saved., and Try again repeats it", async () => {
    render(<SessionPage />);
    failing.add("CompleteLookAhead");
    fireEvent.click(await screen.findByRole("button", { name: "rhythm.session.continue" }));
    await screen.findByText("rhythm.notSaved.message");
    expect(screen.queryByTestId("when-where")).toBeNull();
    failing.clear();
    fireEvent.click(screen.getByRole("button", { name: "rhythm.notSaved.tryAgain" }));
    await screen.findByTestId("when-where");
  });
});

describe("SessionPage: When and where (W38, AC-46, AC-47, S13)", () => {
  beforeEach(() => {
    view = reachedLookAhead({ step: "finish" });
    lookAhead = baseLookAhead({ nextDateKey: "2026-12-04" });
  });

  const field = (key: string) => screen.getByLabelText(`rhythm.session.whenWhere.${key}`) as HTMLInputElement;

  it("opens at the step, names the next date, and a place stops at 80 with one quiet line", async () => {
    render(<SessionPage />);
    await screen.findByTestId("when-where");
    expect(screen.getByText("rhythm.session.whenWhere.prompt")).toBeInTheDocument();
    expect(screen.getByText("Friday, Dec 4")).toBeInTheDocument();
    expect(screen.queryByText("rhythm.session.whenWhere.placeLimit")).toBeNull();
    fireEvent.change(field("where"), { target: { value: "x".repeat(120) } });
    expect(field("where").value).toHaveLength(80);
    expect(screen.getByText("rhythm.session.whenWhere.placeLimit")).toBeInTheDocument();
    expect(field("where").getAttribute("maxlength")).toBe("80");
  });

  it("Finish saves time and place together, then finishes with today's key and goes to Today", async () => {
    render(<SessionPage />);
    await screen.findByTestId("when-where");
    fireEvent.change(field("when"), { target: { value: "19:00" } });
    fireEvent.change(field("where"), { target: { value: "  kitchen table " } });
    fireEvent.click(screen.getByRole("button", { name: "rhythm.session.whenWhere.finish" }));
    await waitFor(() => expect(nav).toHaveBeenCalledWith("/"));
    expect(calls("setWhenWhere")[0][0].variables).toEqual({ sessionId: "s1", whenTime: "19:00", place: "kitchen table" });
    expect(calls("finishSession")[0][0].variables).toEqual({ sessionId: "s1", todayKey: T0 });
  });

  it("with both empty Finish only finishes: nothing to save", async () => {
    render(<SessionPage />);
    await screen.findByTestId("when-where");
    fireEvent.click(screen.getByRole("button", { name: "rhythm.session.whenWhere.finish" }));
    await waitFor(() => expect(nav).toHaveBeenCalledWith("/"));
    expect(calls("setWhenWhere")).toHaveLength(0);
  });

  it("a failed Finish keeps the step with Not saved.; Try again finishes", async () => {
    render(<SessionPage />);
    await screen.findByTestId("when-where");
    failing.add("FinishSession");
    fireEvent.click(screen.getByRole("button", { name: "rhythm.session.whenWhere.finish" }));
    await screen.findByText("rhythm.notSaved.message");
    expect(nav).not.toHaveBeenCalled();
    failing.clear();
    fireEvent.click(screen.getByRole("button", { name: "rhythm.notSaved.tryAgain" }));
    await waitFor(() => expect(nav).toHaveBeenCalledWith("/"));
  });

  it("a failed save of the fields keeps what was typed with Not saved.", async () => {
    render(<SessionPage />);
    await screen.findByTestId("when-where");
    failing.add("SetWhenWhere");
    fireEvent.change(field("where"), { target: { value: "library" } });
    fireEvent.blur(field("where"));
    await screen.findByText("rhythm.notSaved.message");
    expect(field("where").value).toBe("library");
  });

  it("Add to my calendar downloads a file naming the next date and says so in a notice", async () => {
    const createObjectURL = vi.fn(() => "blob:x");
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() });
    render(<SessionPage />);
    await screen.findByTestId("when-where");
    fireEvent.change(field("when"), { target: { value: "19:00" } });
    fireEvent.click(screen.getByRole("button", { name: "rhythm.session.whenWhere.addToCalendar" }));
    expect(click).toHaveBeenCalledTimes(1);
    const blob = (createObjectURL.mock.calls[0] as unknown as [Blob])[0];
    expect(await blob.text()).toContain("DTSTART:20261204T190000");
    expect(screen.getByTestId("session-toast").textContent).toContain("rhythm.session.whenWhere.downloaded");
    click.mockRestore();
  });
});
