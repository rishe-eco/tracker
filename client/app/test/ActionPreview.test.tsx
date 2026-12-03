import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import ActionPreview from "~/components/actions/ActionPreview";
import type { Action } from "~/components/actions/ActionsListPage";

// ── mocks ────────────────────────────────────────────────────────────────────

const mockCall = vi.fn(async (opts?: any) => {
  const q = String(opts?.query ?? "");
  if (q.includes("SetCrossed")) {
    return {
      setCrossed: { action: { id: opts.variables.id, crossedPending: opts.variables.crossed }, moved: false },
    };
  }
  return {};
});

vi.mock("~/api/useApi", () => ({
  useApi: () => ({ call: mockCall }),
}));

// `initReactI18next` is needed even though the test never calls it: the
// component now reaches `~/i18n/config` through `useAppDate`, and that module
// runs `i18n.use(initReactI18next)` at import time.
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: "en", dir: () => "ltr" } }),
  initReactI18next: { type: "3rdParty", init: () => {} },
}));

vi.mock("react-router", () => ({
  useNavigate: () => vi.fn(),
}));

vi.mock("~/components/notes/NotesModal", () => ({
  default: () => null,
}));

vi.mock("~/components/ui/confirm-dialog", () => ({
  ConfirmDialog: ({ open, onConfirm }: any) =>
    open ? <button onClick={onConfirm}>confirm-delete</button> : null,
}));

// ── helpers ───────────────────────────────────────────────────────────────────

const FUTURE_DATE = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
const PAST_DATE = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();

function makeAction(overrides: Partial<Action> = {}): Action {
  return {
    id: "a1",
    title: "Buy milk",
    done: false,
    priority: "P",
    ...overrides,
  };
}

function renderAction(props: Partial<React.ComponentProps<typeof ActionPreview>> = {}) {
  return render(
    <ActionPreview
      action={makeAction(props.action as any)}
      {...props}
    />
  );
}

beforeEach(() => {
  vi.clearAllMocks();
});

// ── tests ─────────────────────────────────────────────────────────────────────

describe("ActionPreview rendering", () => {
  it("renders the action title", () => {
    renderAction({ action: makeAction({ title: "Do laundry" }) });
    expect(screen.getByText("Do laundry")).toBeInTheDocument();
  });

  it("renders the cross-out control filled when action.crossedPending=true", () => {
    renderAction({ action: makeAction({ crossedPending: true }) });
    expect(screen.getByRole("button", { pressed: true })).toBeInTheDocument();
  });

  it("renders the cross-out control unfilled when action.crossedPending=false", () => {
    renderAction({ action: makeAction({ crossedPending: false }) });
    expect(screen.getByRole("button", { pressed: false })).toBeInTheDocument();
  });

  it("hides the cross-out control on a fated action (PD-19)", () => {
    renderAction({ action: makeAction({ actionFate: "Backlog" }) });
    expect(screen.queryByRole("button", { pressed: false })).toBeNull();
  });

  it("hides the cross-out control on a 'just to know' action (AC-20)", () => {
    renderAction({ action: makeAction({ reviewSetting: "justToKnow" }) });
    expect(screen.queryByRole("button", { pressed: false })).toBeNull();
  });

  it("shows Backlog status when action has no tbd date", () => {
    renderAction({ action: makeAction({ done: false }) });
    expect(screen.getByText("goalManage.statusBacklog")).toBeInTheDocument();
  });

  it("shows Done status when action.done=true", () => {
    renderAction({ action: makeAction({ done: true }) });
    expect(screen.getByText("goalManage.statusDone")).toBeInTheDocument();
  });

  it("shows TBD status for a future tbd date", () => {
    renderAction({ action: makeAction({ done: false, tbd: FUTURE_DATE as any }) });
    expect(screen.getByText("goalManage.statusTbd")).toBeInTheDocument();
  });

  it("shows Ignored status for a past tbd date", () => {
    renderAction({ action: makeAction({ done: false, tbd: PAST_DATE as any }) });
    expect(screen.getByText("goalManage.statusIgnored")).toBeInTheDocument();
  });
});

describe("ActionPreview cross-out (SR1, toggleAction is gone)", () => {
  it("calls SetCrossed with today's key when the control is clicked", async () => {
    renderAction({ action: makeAction({ crossedPending: false }) });
    fireEvent.click(screen.getByRole("button", { pressed: false }));
    await waitFor(() => expect(mockCall).toHaveBeenCalledOnce());
    const call = mockCall.mock.calls[0][0];
    expect(String(call.query)).toContain("SetCrossed");
    expect(call.variables).toMatchObject({ id: "a1", crossed: true });
  });

  it("never touches done: it is not in SetCrossed's variables", async () => {
    renderAction({ action: makeAction({ crossedPending: false, done: false }) });
    fireEvent.click(screen.getByRole("button", { pressed: false }));
    await waitFor(() => expect(mockCall).toHaveBeenCalledOnce());
    expect(mockCall.mock.calls[0][0].variables).not.toHaveProperty("done");
  });

  // Re-review item 5: SR1 left a failed save on screen as the person left it,
  // with "Not saved." under it, rather than putting the control back.
  it("a failed save keeps the row crossed and shows Not saved. (re-review item 5)", async () => {
    mockCall.mockImplementationOnce(async () => null as any);
    renderAction({ action: makeAction({ crossedPending: false }) });
    fireEvent.click(screen.getByRole("button", { pressed: false }));
    await screen.findByText("rhythm.notSaved.message");
    expect(screen.getByTestId("cross-out-control").getAttribute("aria-pressed")).toBe("true");
  });

  // Re-review item 4.
  it("a second tap while the save is in flight sends nothing (re-review item 4)", async () => {
    let release: (v: any) => void = () => {};
    mockCall.mockImplementationOnce(
      () => new Promise((resolve) => (release = resolve))
    );
    renderAction({ action: makeAction({ crossedPending: false }) });
    const control = screen.getByTestId("cross-out-control");
    fireEvent.click(control);
    fireEvent.click(control);
    expect(mockCall).toHaveBeenCalledTimes(1);
    release({ setCrossed: { action: { id: "a1", crossedPending: true }, moved: false } });
    await waitFor(() => expect(control.getAttribute("aria-pressed")).toBe("true"));
  });

  it("activating the control inside a link row never navigates (AC-21)", () => {
    const rowClick = vi.fn();
    render(
      // A stand-in for a row that is itself a link: the control's own
      // stopPropagation must stop the click before it reaches this handler.
      <div onClick={rowClick}>
        <ActionPreview action={makeAction({ crossedPending: false })} />
      </div>
    );
    fireEvent.click(screen.getByRole("button", { pressed: false }));
    expect(rowClick).not.toHaveBeenCalled();
  });
});

describe("ActionPreview delete", () => {
  it("calls DELETE_ACTION and onDelete prop after confirmation", async () => {
    const onDelete = vi.fn();
    renderAction({ action: makeAction(), onDelete });

    // Delete is in the row's More menu (feedback item 1).
    fireEvent.click(screen.getByRole("button", { name: "rhythm.row.moreLabel" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "rhythm.row.delete" }));

    // ConfirmDialog mock renders confirm button when open=true
    const confirmBtn = await screen.findByText("confirm-delete");
    fireEvent.click(confirmBtn);

    await waitFor(() => expect(mockCall).toHaveBeenCalled());
    await waitFor(() => expect(onDelete).toHaveBeenCalledWith("a1"));
  });
});
