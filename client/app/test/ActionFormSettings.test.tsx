/**
 * ActionForm (session rhythm SR3): the review setting, no estimate or start
 * time required (AC-26), and an edit that never sends `done` (D-3, AC-36).
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import ActionForm from "~/components/actions/ActionForm";
import { toLocalDateString } from "~/utils/dateUtils";

const TODAY = toLocalDateString(new Date());

let currentAction: any;
let routeId: string | undefined = "a1";

const mockCall = vi.fn(async (opts?: any) => {
  const q = String(opts?.query ?? "");
  if (q.includes("GetAction(")) return { action: currentAction };
  if (q.includes("GetTags")) return { tags: [] };
  if (q.includes("GetProjects")) return { projects: [] };
  if (q.includes("UpdateAction")) return { updateAction: { id: "a1" } };
  if (q.includes("AddAction")) return { addAction: { id: "new" } };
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
  useLocation: () => ({ state: null }),
  useSearchParams: () => [new URLSearchParams(""), () => {}],
  Link: ({ to, children }: any) => <a href={typeof to === "string" ? to : "#"}>{children}</a>,
}));
vi.mock("~/components/ui/confirm-dialog", () => ({ ConfirmDialog: () => null }));
vi.mock("~/layout/InternalPageLayout", () => ({
  default: ({ children, title }: any) => (
    <div>
      <h1>{title}</h1>
      {children}
    </div>
  ),
}));

beforeEach(() => {
  mockCall.mockClear();
  routeId = "a1";
  currentAction = {
    id: "a1",
    title: "Stretch",
    tbd: `${TODAY}T00:00:00.000Z`,
    done: true,
    estimatedTimeMinutes: null,
    startTimeOfDay: null,
    reviewSetting: "dontAsk",
    isGathered: false,
    sourceType: null,
    project: null,
    tags: [],
  };
});

describe("ActionForm — item settings", () => {
  it("shows the saved review setting, with each choice's help line (W39)", async () => {
    render(<ActionForm />);
    await waitFor(() => expect((screen.getByLabelText(/rhythm.reviewSetting.dontAsk/) as HTMLInputElement).checked).toBe(true));
    expect(screen.getByText("rhythm.reviewSetting.askHelp")).toBeInTheDocument();
    expect(screen.getByText("rhythm.reviewSetting.dontAskHelp")).toBeInTheDocument();
    expect(screen.getByText("rhythm.reviewSetting.justToKnowHelp")).toBeInTheDocument();
  });

  it("saves a dated-today action with no estimate and no start time, never sending done, with the chosen setting (AC-26, D-3)", async () => {
    render(<ActionForm />);
    await waitFor(() => expect(screen.getByLabelText(/rhythm.reviewSetting.dontAsk/)).toBeChecked());
    fireEvent.click(screen.getByLabelText(/rhythm.reviewSetting.justToKnow/));
    fireEvent.click(screen.getByRole("button", { name: "actions.update" }));
    await waitFor(() => expect(callsTo("UpdateAction")).toHaveLength(1));
    const v = callsTo("UpdateAction")[0][0].variables;
    expect(v).not.toHaveProperty("done");
    expect(v.reviewSetting).toBe("justToKnow");
    expect(v.tbd).toBe(TODAY);
    expect(v.estimatedTimeMinutes).toBeUndefined();
    expect(v.startTimeOfDay).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("still refuses a typed estimate out of range", async () => {
    render(<ActionForm />);
    await waitFor(() => expect(screen.getByLabelText(/rhythm.reviewSetting.dontAsk/)).toBeChecked());
    fireEvent.change(document.getElementById("estimatedTimeMinutes")!, { target: { value: "1500" } });
    // submit, not a click: the number input's own max would stop a click before our handler.
    fireEvent.submit(document.getElementById("estimatedTimeMinutes")!.closest("form")!);
    expect(await screen.findByText("actions.errors.estimatedRange")).toBeInTheDocument();
    expect(callsTo("UpdateAction")).toHaveLength(0);
  });

  it("labels the start time and the estimate as optional, as words, not source text (AC-26)", async () => {
    render(<ActionForm />);
    await waitFor(() => expect(screen.getByLabelText(/rhythm.reviewSetting.dontAsk/)).toBeChecked());
    for (const id of ["startTimeOfDay", "estimatedTimeMinutes"]) {
      const label = document.querySelector(`label[for="${id}"]`)!;
      expect(label.textContent).toContain("(actions.optional)");
      expect(label.textContent).not.toMatch(/[`$]/);
    }
  });

  it("labels the new form's start time and estimate as optional too", async () => {
    routeId = undefined;
    render(<ActionForm />);
    for (const id of ["startTimeOfDay", "estimatedTimeMinutes"]) {
      const label = document.querySelector(`label[for="${id}"]`)!;
      expect(label.textContent).toContain("(actions.optional)");
      expect(label.textContent).not.toMatch(/[`$]/);
    }
  });

  it("a new action defaults to Ask me and sends it", async () => {
    routeId = undefined;
    render(<ActionForm />);
    expect(screen.getByLabelText(/rhythm.reviewSetting.ask$|rhythm.reviewSetting.ask[^H]/)).toBeChecked();
    fireEvent.change(document.getElementById("title")!, { target: { value: "New one" } });
    fireEvent.click(screen.getByRole("button", { name: "actions.create" }));
    await waitFor(() => expect(callsTo("AddAction")).toHaveLength(1));
    expect(callsTo("AddAction")[0][0].variables.reviewSetting).toBe("ask");
  });
});

describe("ActionForm — the estimate's help line (AC-26)", () => {
  // Read as plain JSON: this file mocks react-i18next, so the words are checked here.
  const read = (lang: string) =>
    JSON.parse(readFileSync(resolve(__dirname, `../locales/${lang}/common.json`), "utf8"));

  it("no longer says an estimate is required once a date is set, in either language", () => {
    expect(read("en").actions.maxTimeHelp).not.toMatch(/required/i);
    expect(read("fa").actions.maxTimeHelp).not.toMatch(/الزامی/);
  });

  it("keeps the 24-hour limit, in Western digits (convention 7d)", () => {
    expect(read("en").actions.maxTimeHelp).toContain("1440");
    expect(read("fa").actions.maxTimeHelp).toContain("1440");
    expect(read("fa").actions.maxTimeHelp).not.toMatch(/[\u06F0-\u06F9\u0660-\u0669]/);
  });
});
