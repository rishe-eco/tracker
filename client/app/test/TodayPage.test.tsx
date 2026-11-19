/**
 * Today's states (build plan §5 SR2): the "Crossed out" fold hidden when
 * nothing is crossed (AC-68, J2.1a), and a failed load showing the one line
 * with Try again rather than the empty line (W28, D-6) — proven here per the
 * card rather than driven in a browser.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import TodayPage from "~/components/today/TodayPage";

let dayListResult: any[] | null = [];
let dayListShouldFail = false;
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

  it('shows "Today didn\'t load." with Try again on a failed load, never the empty line (W28, D-6)', async () => {
    dayListShouldFail = true;
    render(<TodayPage />);
    await waitFor(() => expect(screen.getByText("rhythm.today.loadError")).not.toBeNull());
    expect(screen.getByText("rhythm.today.tryAgain")).not.toBeNull();
    expect(screen.queryByText("rhythm.today.empty")).toBeNull();
    // The session line comes from the same load, so it's absent too (W28).
    expect(screen.queryByTestId("session-line")).toBeNull();
  });
});
