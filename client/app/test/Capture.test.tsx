/**
 * Quick capture (build plan §5 SR3): the sheet, its focus trap, `N`, and the
 * top bar. Thin on purpose — the rules (title bounds, the date before today)
 * are proven against the API in `capture.integration`; this file proves the
 * client prevents the cases and sends the right call.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, act } from "@testing-library/react";
import AppTopBar from "~/components/capture/AppTopBar";
import CaptureSheet from "~/components/capture/CaptureSheet";
import { useFocusTrap } from "~/utils/useFocusTrap";
import { useCaptureKey } from "~/utils/useCaptureKey";
import { useRef } from "react";

let captureShouldFail = false;
const mockCall = vi.fn(async (opts?: any) => {
  const q = String(opts?.query ?? "");
  if (q.includes("CaptureAction")) {
    if (captureShouldFail) return null;
    return { captureAction: { id: "new", title: opts.variables.title, tbd: null } };
  }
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

beforeEach(() => {
  mockCall.mockClear();
  captureShouldFail = false;
});

afterEach(() => {
  vi.useRealTimers();
});

const titleInput = () => screen.getByLabelText("rhythm.capture.titleLabel") as HTMLInputElement;
const addButton = () => screen.getByRole("button", { name: "rhythm.capture.submit" });
const captureCalls = () => mockCall.mock.calls.filter((c) => String(c[0]?.query).includes("CaptureAction"));

function keyDown(init: KeyboardEventInit & { code: string }, target: Element | Window = window) {
  const ev = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init });
  act(() => {
    target.dispatchEvent(ev);
  });
  return ev;
}

describe("CaptureSheet", () => {
  it("opens with focus on the title and the day reading Today (AC-27, W9)", () => {
    render(<CaptureSheet onClose={() => {}} onCaptured={() => {}} />);
    expect(document.activeElement).toBe(titleInput());
    expect(screen.getByRole("button", { name: "rhythm.capture.today" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("saves with only a title: today's key at save, no date sent (AC-24)", async () => {
    const onCaptured = vi.fn();
    render(<CaptureSheet onClose={() => {}} onCaptured={onCaptured} />);
    fireEvent.change(titleInput(), { target: { value: "  Book dentist  " } });
    fireEvent.click(addButton());
    await waitFor(() => expect(captureCalls()).toHaveLength(1));
    const v = captureCalls()[0][0].variables;
    expect(v.title).toBe("Book dentist");
    expect(v.todayKey).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(v).not.toHaveProperty("dateKey");
    expect(v).not.toHaveProperty("noDate");
    expect(v).not.toHaveProperty("startTimeOfDay");
    await waitFor(() =>
      expect(onCaptured).toHaveBeenCalledWith({ dateKey: v.todayKey, toast: "rhythm.capture.added.today" })
    );
  });

  it("Enter in the title saves", async () => {
    render(<CaptureSheet onClose={() => {}} onCaptured={() => {}} />);
    fireEvent.change(titleInput(), { target: { value: "Pay rent" } });
    fireEvent.submit(titleInput().closest("form")!);
    await waitFor(() => expect(captureCalls()).toHaveLength(1));
  });

  it("refuses three spaces and 201 characters with a message, saves nothing, stays open (AC-25)", async () => {
    const onCaptured = vi.fn();
    render(<CaptureSheet onClose={() => {}} onCaptured={onCaptured} />);
    fireEvent.change(titleInput(), { target: { value: "   " } });
    fireEvent.click(addButton());
    expect(await screen.findByText("rhythm.capture.errors.titleEmpty")).not.toBeNull();
    fireEvent.change(titleInput(), { target: { value: "a".repeat(201) } });
    fireEvent.click(addButton());
    expect(await screen.findByText("rhythm.capture.errors.titleTooLong")).not.toBeNull();
    expect(titleInput().value).toHaveLength(201); // the text stays
    fireEvent.change(titleInput(), { target: { value: "a".repeat(200) } });
    fireEvent.click(addButton());
    await waitFor(() => expect(captureCalls()).toHaveLength(1));
    expect(onCaptured).toHaveBeenCalled();
  });

  it("No date yet sends noDate and hides the time chip", async () => {
    render(<CaptureSheet onClose={() => {}} onCaptured={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "rhythm.capture.today" })); // opens the chips
    fireEvent.click(screen.getByRole("button", { name: "rhythm.capture.noDate" }));
    expect(screen.queryByRole("button", { name: "rhythm.capture.time" })).toBeNull();
    fireEvent.change(titleInput(), { target: { value: "Someday" } });
    fireEvent.click(addButton());
    await waitFor(() => expect(captureCalls()).toHaveLength(1));
    const v = captureCalls()[0][0].variables;
    expect(v.noDate).toBe(true);
    expect(v).not.toHaveProperty("dateKey");
  });

  it("a chosen weekday and time send the day and HH:mm", async () => {
    render(<CaptureSheet onClose={() => {}} onCaptured={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "rhythm.capture.today" }));
    fireEvent.click(screen.getByRole("button", { name: "rhythm.capture.tomorrow" }));
    fireEvent.click(screen.getByRole("button", { name: "rhythm.capture.time" }));
    fireEvent.change(screen.getByLabelText("rhythm.capture.timeLabel"), { target: { value: "09:30" } });
    fireEvent.change(titleInput(), { target: { value: "Dentist" } });
    fireEvent.click(addButton());
    await waitFor(() => expect(captureCalls()).toHaveLength(1));
    const v = captureCalls()[0][0].variables;
    expect(v.dateKey).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(v.dateKey > v.todayKey).toBe(true);
    expect(v.startTimeOfDay).toBe("09:30");
  });

  it("a typed date before today snaps to today: no earlier day can be picked (AC-71)", async () => {
    render(<CaptureSheet onClose={() => {}} onCaptured={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "rhythm.capture.today" }));
    fireEvent.click(screen.getByRole("button", { name: "rhythm.capture.pickDate" }));
    const picker = screen.getByLabelText("rhythm.capture.pickDateLabel") as HTMLInputElement;
    expect(picker.min).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    fireEvent.change(picker, { target: { value: "2000-01-01" } });
    expect((screen.getByLabelText("rhythm.capture.pickDateLabel") as HTMLInputElement).value).toBe(picker.min);
    fireEvent.change(titleInput(), { target: { value: "Late" } });
    fireEvent.click(addButton());
    await waitFor(() => expect(captureCalls()).toHaveLength(1));
    expect(captureCalls()[0][0].variables.dateKey >= captureCalls()[0][0].variables.todayKey).toBe(true);
  });

  it("a failed save keeps the text and the day, with Not saved. in the sheet (W29)", async () => {
    captureShouldFail = true;
    const onCaptured = vi.fn();
    render(<CaptureSheet onClose={() => {}} onCaptured={onCaptured} />);
    fireEvent.change(titleInput(), { target: { value: "Book dentist" } });
    fireEvent.click(addButton());
    expect(await screen.findByText("rhythm.notSaved.message")).not.toBeNull();
    expect(titleInput().value).toBe("Book dentist");
    expect(onCaptured).not.toHaveBeenCalled();
    captureShouldFail = false;
    fireEvent.click(screen.getByText("rhythm.notSaved.tryAgain"));
    await waitFor(() => expect(onCaptured).toHaveBeenCalled());
  });

  it("Escape and a click outside close it with nothing saved, even with a title typed (W12)", () => {
    const onClose = vi.fn();
    render(<CaptureSheet onClose={onClose} onCaptured={() => {}} />);
    fireEvent.change(titleInput(), { target: { value: "Half typed" } });
    keyDown({ key: "Escape", code: "Escape" }, titleInput());
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId("capture-sheet"));
    expect(onClose).toHaveBeenCalledTimes(2);
    expect(captureCalls()).toHaveLength(0);
  });

  // The trap: "today" is the client's key at SAVE. Only Date is faked, so the
  // component's own timers and React keep running.
  it("midnight between open and save: the Today chip sends the key at save", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 2, 10, 23, 59, 0));
    render(<CaptureSheet onClose={() => {}} onCaptured={() => {}} />);
    fireEvent.change(titleInput(), { target: { value: "Late night" } });
    vi.setSystemTime(new Date(2026, 2, 11, 0, 1, 0));
    fireEvent.click(addButton());
    await waitFor(() => expect(captureCalls()).toHaveLength(1));
    const v = captureCalls()[0][0].variables;
    expect(v.todayKey).toBe("2026-03-11");
    expect(v).not.toHaveProperty("dateKey");
  });

  it("midnight: a day chosen before midnight that is now past moves up to today, never sent earlier", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 2, 10, 23, 59, 0));
    render(<CaptureSheet onClose={() => {}} onCaptured={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "rhythm.capture.today" }));
    fireEvent.click(screen.getByRole("button", { name: "rhythm.capture.pickDate" })); // today, 2026-03-10
    fireEvent.change(titleInput(), { target: { value: "Picked today" } });
    vi.setSystemTime(new Date(2026, 2, 11, 0, 1, 0));
    fireEvent.click(addButton());
    await waitFor(() => expect(captureCalls()).toHaveLength(1));
    expect(captureCalls()[0][0].variables).toMatchObject({ todayKey: "2026-03-11", dateKey: "2026-03-11" });
  });
});

describe("CaptureSheet fixed to a day (SR7, W23)", () => {
  it("shows the day as its only placement and saves to it", async () => {
    const onCaptured = vi.fn();
    render(<CaptureSheet fixedDateKey="2999-01-05" onClose={() => {}} onCaptured={onCaptured} />);
    expect(screen.getByTestId("capture-fixed-day")).toBeTruthy();
    for (const key of ["today", "tomorrow", "pickDate", "noDate"]) {
      expect(screen.queryByRole("button", { name: `rhythm.capture.${key}` })).toBeNull();
    }
    // The time stays available: a day can hold a time.
    expect(screen.getByRole("button", { name: "rhythm.capture.time" })).toBeTruthy();
    fireEvent.change(titleInput(), { target: { value: "Buy stamps" } });
    fireEvent.click(addButton());
    await waitFor(() => expect(captureCalls()).toHaveLength(1));
    const v = captureCalls()[0][0].variables;
    expect(v.dateKey).toBe("2999-01-05");
    expect(v).not.toHaveProperty("noDate");
    await waitFor(() => expect(onCaptured).toHaveBeenCalledWith(expect.objectContaining({ dateKey: "2999-01-05" })));
  });

  it("a fixed day that has passed by the time of saving is moved up to today, as any chosen day is", async () => {
    render(<CaptureSheet fixedDateKey="2000-01-05" onClose={() => {}} onCaptured={() => {}} />);
    fireEvent.change(titleInput(), { target: { value: "Late" } });
    fireEvent.click(addButton());
    await waitFor(() => expect(captureCalls()).toHaveLength(1));
    expect(captureCalls()[0][0].variables.dateKey).toBe(captureCalls()[0][0].variables.todayKey);
  });
});

describe("useFocusTrap", () => {
  function Harness({ onEscape }: { onEscape?: () => void }) {
    const ref = useRef<HTMLDivElement>(null);
    useFocusTrap(ref, true, onEscape);
    return (
      <div ref={ref}>
        <button>first</button>
        <input data-testid="mid" />
        <button>last</button>
      </div>
    );
  }

  it("wraps Tab and Shift+Tab inside, and returns focus to where it was on close", () => {
    const outside = document.createElement("button");
    outside.textContent = "outside";
    document.body.appendChild(outside);
    outside.focus();
    const { unmount } = render(<Harness />);
    expect(document.activeElement).toBe(screen.getByText("first"));

    screen.getByText("last").focus();
    keyDown({ key: "Tab", code: "Tab" }, document.activeElement!);
    expect(document.activeElement).toBe(screen.getByText("first"));

    keyDown({ key: "Tab", code: "Tab", shiftKey: true }, document.activeElement!);
    expect(document.activeElement).toBe(screen.getByText("last"));

    unmount();
    expect(document.activeElement).toBe(outside);
    outside.remove();
  });
});

describe("useCaptureKey (AC-23)", () => {
  function KeyHarness({ onOpen }: { onOpen: () => void }) {
    useCaptureKey(onOpen);
    return (
      <div>
        <input data-testid="field" />
        <textarea data-testid="area" />
        <div data-testid="editable" contentEditable suppressContentEditableWarning />
      </div>
    );
  }

  it("opens on the physical N key, including the Persian layout where it types د", () => {
    const onOpen = vi.fn();
    render(<KeyHarness onOpen={onOpen} />);
    keyDown({ key: "n", code: "KeyN" });
    keyDown({ key: "د", code: "KeyN" });
    expect(onOpen).toHaveBeenCalledTimes(2);
  });

  it("matches the code, never the key: a key N on another code does nothing", () => {
    const onOpen = vi.fn();
    render(<KeyHarness onOpen={onOpen} />);
    keyDown({ key: "n", code: "KeyM" });
    expect(onOpen).not.toHaveBeenCalled();
  });

  it("a typed n in a field, a textarea or an editable is only typed (J2.8)", () => {
    const onOpen = vi.fn();
    render(<KeyHarness onOpen={onOpen} />);
    for (const id of ["field", "area", "editable"]) {
      const el = screen.getByTestId(id) as HTMLElement;
      el.focus();
      const ev = keyDown({ key: "n", code: "KeyN" }, el);
      expect(ev.defaultPrevented).toBe(false);
    }
    expect(onOpen).not.toHaveBeenCalled();
  });

  it("ignores modifiers, composition, repeat, and any open dialog", () => {
    const onOpen = vi.fn();
    render(<KeyHarness onOpen={onOpen} />);
    keyDown({ key: "n", code: "KeyN", ctrlKey: true });
    keyDown({ key: "n", code: "KeyN", metaKey: true });
    keyDown({ key: "n", code: "KeyN", altKey: true });
    keyDown({ key: "N", code: "KeyN", shiftKey: true });
    keyDown({ key: "n", code: "KeyN", repeat: true });
    keyDown({ key: "n", code: "KeyN", isComposing: true });
    expect(onOpen).not.toHaveBeenCalled();

    const dialog = document.createElement("div");
    dialog.setAttribute("aria-modal", "true");
    document.body.appendChild(dialog);
    keyDown({ key: "n", code: "KeyN" });
    expect(onOpen).not.toHaveBeenCalled();
    dialog.remove();
    keyDown({ key: "n", code: "KeyN" });
    expect(onOpen).toHaveBeenCalledTimes(1);
  });
});

describe("AppTopBar", () => {
  it("has one control named Add; it and N open the sheet, which a save closes with a toast and an event (J2.7, J2.9)", async () => {
    const captured = vi.fn();
    window.addEventListener("tracker:captured", captured);
    render(<AppTopBar />);
    const add = screen.getByRole("button", { name: "rhythm.topBar.add" });
    expect(screen.queryByTestId("capture-sheet")).toBeNull();

    keyDown({ key: "n", code: "KeyN" });
    expect(screen.getByTestId("capture-sheet")).not.toBeNull();
    keyDown({ key: "Escape", code: "Escape" }, titleInput());
    expect(screen.queryByTestId("capture-sheet")).toBeNull();

    fireEvent.click(add);
    fireEvent.change(titleInput(), { target: { value: "Book dentist" } });
    fireEvent.click(addButton());
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("rhythm.capture.added.today"));
    expect(screen.queryByTestId("capture-sheet")).toBeNull();
    expect(captured).toHaveBeenCalledTimes(1);
    expect((captured.mock.calls[0][0] as CustomEvent).detail.dateKey).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    window.removeEventListener("tracker:captured", captured);
  });
});
