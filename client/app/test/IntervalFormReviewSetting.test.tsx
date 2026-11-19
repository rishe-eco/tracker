/**
 * IntervalForm's review setting (SR3's row, SR9 item 8): in both modes the
 * saved variables carry the chosen setting, the new form sends "ask" by
 * default, and an edit form reads the stored setting back before it saves.
 * `useApi` is mocked; nothing else about the form is under test.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import IntervalForm from "~/components/intervals/IntervalForm";

// jsdom has no ResizeObserver; the form's Radix Switch measures with one.
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });

let routeId: string | undefined;
let stored: any;

const mockCall = vi.fn(async (opts?: any) => {
  const q = String(opts?.query ?? "");
  if (q.includes("GetInterval")) return { interval: stored };
  if (q.includes("GetRoutine")) return { routine: stored };
  if (q.includes("UpdateInterval")) return { updateInterval: { id: "x1" } };
  if (q.includes("UpdateRoutine")) return { updateRoutine: { id: "x1" } };
  if (q.includes("AddInterval")) return { addInterval: { id: "new" } };
  if (q.includes("AddRoutine")) return { addRoutine: { id: "new" } };
  if (q.includes("GetAllGoals") || q.includes("GetGoals")) return { goals: [] };
  if (q.includes("GetProjects")) return { projects: [] };
  return {};
});
const callsTo = (name: string) => mockCall.mock.calls.filter((c) => String(c[0]?.query).includes(name));

vi.mock("~/api/useApi", () => ({ useApi: () => ({ call: mockCall }) }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: "en", dir: () => "ltr" } }),
  initReactI18next: { type: "3rdParty", init: () => {} },
}));
vi.mock("react-router", () => ({
  useNavigate: () => vi.fn(),
  useParams: () => ({ id: routeId }),
  useSearchParams: () => [new URLSearchParams(""), () => {}],
  Link: ({ to, children }: any) => <a href={typeof to === "string" ? to : "#"}>{children}</a>,
}));
vi.mock("~/components/ui/confirm-dialog", () => ({ ConfirmDialog: () => null }));
vi.mock("~/components/tags/useTagVocabulary", () => ({
  useTagVocabulary: () => ({ availableTags: [], createTag: vi.fn() }),
}));
vi.mock("~/components/tags/TagPicker", () => ({ default: () => null }));
vi.mock("~/components/schedule/RecurrenceControl", () => ({
  default: () => null,
  toDateTimeLocal: (v: string) => v,
  fromDateTimeLocal: (v: string) => v,
}));
vi.mock("~/components/ui/date-field", () => ({ DateTimeField: () => null }));
vi.mock("~/layout/InternalPageLayout", () => ({
  default: ({ children, title }: any) => (
    <div>
      <h1>{title}</h1>
      {children}
    </div>
  ),
}));

const radio = (name: string) => screen.getByLabelText(new RegExp(`rhythm\\.reviewSetting\\.${name}(?!Help)`)) as HTMLInputElement;

beforeEach(() => {
  mockCall.mockClear();
  routeId = undefined;
  stored = {
    id: "x1",
    title: "Water the plants",
    status: "active",
    estimatedTimeMinutes: 10,
    repeatValue: 1,
    repeatUnit: "day",
    customRepeatDates: [],
    customRepeatRule: null,
    predictedToDoTime: null,
    timeOfDayBlocks: [],
    steps: [{ id: "s1", title: "Fill the can", order: 0 }],
    reviewSetting: "justToKnow",
    tags: [],
    goal: null,
    milestone: null,
    project: null,
  };
});

/** A new form filled to the point it can save. */
async function fillNew() {
  fireEvent.change(document.getElementById("title")!, { target: { value: "Stretch" } });
  fireEvent.change(document.getElementById("estimatedTimeMinutes")!, { target: { value: "5" } });
  fireEvent.click(screen.getByRole("button", { name: /intervals\.addStep/ }));
  const step = await screen.findByPlaceholderText("intervals.stepTitle");
  fireEvent.change(step, { target: { value: "Reach" } });
}

for (const [mode, add, update, key] of [
  ["interval", "AddInterval", "UpdateInterval", "addInterval"],
  ["routine", "AddRoutine", "UpdateRoutine", "addRoutine"],
] as const) {
  describe(`IntervalForm (${mode}) — the review setting`, () => {
    it("a new one defaults to Ask me and sends the setting it is saved with", async () => {
      render(<IntervalForm mode={mode} />);
      expect(radio("ask")).toBeChecked();
      await fillNew();
      fireEvent.click(radio("dontAsk"));
      fireEvent.click(screen.getByRole("button", { name: "intervals.save" }));
      await waitFor(() => expect(callsTo(add)).toHaveLength(1));
      const v = callsTo(add)[0][0].variables;
      expect(v.reviewSetting).toBe("dontAsk");
      expect(key).toBeTruthy();
    });

    it("an untouched new one saves with ask", async () => {
      render(<IntervalForm mode={mode} />);
      await fillNew();
      fireEvent.click(screen.getByRole("button", { name: "intervals.save" }));
      await waitFor(() => expect(callsTo(add)).toHaveLength(1));
      expect(callsTo(add)[0][0].variables.reviewSetting).toBe("ask");
    });

    it("an edit reads the stored setting back, and sends it unchanged on save", async () => {
      routeId = "x1";
      render(<IntervalForm mode={mode} />);
      await waitFor(() => expect(radio("justToKnow")).toBeChecked());
      expect(radio("ask")).not.toBeChecked();
      fireEvent.click(screen.getByRole("button", { name: "intervals.save" }));
      await waitFor(() => expect(callsTo(update)).toHaveLength(1));
      expect(callsTo(update)[0][0].variables.reviewSetting).toBe("justToKnow");
    });

    it("an edit sends a changed setting", async () => {
      routeId = "x1";
      render(<IntervalForm mode={mode} />);
      await waitFor(() => expect(radio("justToKnow")).toBeChecked());
      fireEvent.click(radio("ask"));
      fireEvent.click(screen.getByRole("button", { name: "intervals.save" }));
      await waitFor(() => expect(callsTo(update)).toHaveLength(1));
      expect(callsTo(update)[0][0].variables.reviewSetting).toBe("ask");
    });
  });
}
