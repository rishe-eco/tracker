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

const calls = (name: string) => mockCall.mock.calls.filter(([o]) => String(o?.query).includes(`${name}(`));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 1, 10, 0, 0));
  mockCall.mockClear();
  failing = new Set();
  spacing = 3;
  loadFails = false;
  view = baseView([]);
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
    await screen.findByTestId("step-placeholder");
    expect(calls("completeLookBack")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "rhythm.session.steps.lookBack" }));
    await screen.findByText("Review draft");
  });

  it("a failed Skip the rest keeps the step with Not saved., and Try again repeats it", async () => {
    failing.add("CompleteLookBack");
    render(<SessionPage />);
    fireEvent.click(await screen.findByRole("button", { name: "rhythm.session.skipRest" }));
    await screen.findByText("rhythm.notSaved.message");
    expect(screen.queryByTestId("step-placeholder")).toBeNull();
    expect(screen.getByText("Review draft")).toBeInTheDocument();
    failing.clear();
    fireEvent.click(screen.getByRole("button", { name: "rhythm.notSaved.tryAgain" }));
    await screen.findByTestId("step-placeholder");
  });

  it("with every item answered the foot's primary is Look ahead (W17)", async () => {
    view = baseView([{ dateKey: "2026-11-30", items: [item("a1", "Review draft", { answer: "happened" })] }]);
    render(<SessionPage />);
    fireEvent.click(await screen.findByRole("button", { name: "rhythm.session.lookAhead" }));
    await screen.findByTestId("step-placeholder");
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
