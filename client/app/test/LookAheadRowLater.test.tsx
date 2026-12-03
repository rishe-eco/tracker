/**
 * The look-ahead row's "Later…" date (SR9 item 9): in Gregorian mode a change
 * only keeps a draft, and Enter or leaving the field commits it once; in
 * Jalali mode the field's one change (a click on its grid) commits at once.
 * The date field is stubbed to expose its change, blur and key events.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import LookAheadRow from "~/components/session/LookAheadRow";

let calendar: "gregorian" | "jalali" = "gregorian";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: "en", dir: () => "ltr" } }),
}));
vi.mock("~/i18n/useAppDate", () => ({ useAppDate: () => ({ calendar }) }));
vi.mock("@dnd-kit/sortable", () => ({
  useSortable: () => ({ attributes: {}, listeners: {}, setNodeRef: () => {}, setActivatorNodeRef: () => {}, transform: null, transition: undefined, isDragging: false }),
}));
vi.mock("~/components/rhythm/ActionRowActions", () => ({ default: () => null }));
vi.mock("~/components/ui/date-field", () => ({
  DateField: ({ value, onChange, onBlur, onKeyDown, ...rest }: any) => (
    <input data-testid="later" value={value} onChange={(e) => onChange?.({ target: { value: e.target.value } })} onBlur={onBlur} onKeyDown={onKeyDown} aria-label={rest["aria-label"]} />
  ),
}));

const onPlan = vi.fn();

function renderRow(pending: string | null = null) {
  render(
    <LookAheadRow
      item={{ action: { id: "a1", title: "Read", startTimeOfDay: null }, overlaps: false } as any}
      dateKey="2026-12-02"
      otherDayKeys={["2026-12-03"]}
      laterMinKey="2026-12-09"
      dayLabel={(k) => k}
      menuOpen
      onToggleMenu={() => {}}
      canMoveUp={false}
      canMoveDown={false}
      onMove={() => {}}
      onPlan={onPlan}
      onSetTime={() => {}}
      onRemove={() => {}}
      onDeleted={() => {}}
      band={null}
      pending={pending}
      onRetry={null}
    />
  );
  fireEvent.click(screen.getByRole("button", { name: "rhythm.session.lookAheadStep.later" }));
  return screen.getByTestId("later") as HTMLInputElement;
}

beforeEach(() => {
  onPlan.mockClear();
  calendar = "gregorian";
});

describe("LookAheadRow — Later…", () => {
  it("Gregorian: changes keep a draft and send nothing; Enter sends the draft once", () => {
    const field = renderRow();
    fireEvent.change(field, { target: { value: "2026-12-20" } });
    fireEvent.change(field, { target: { value: "2026-12-21" } });
    expect(onPlan).not.toHaveBeenCalled();
    expect(field.value).toBe("2026-12-21");
    fireEvent.keyDown(field, { key: "Enter" });
    expect(onPlan).toHaveBeenCalledTimes(1);
    expect(onPlan).toHaveBeenCalledWith("2026-12-21");
  });

  it("Gregorian: leaving the field sends the draft; a blur with no change, an early day or a half-typed day sends nothing", () => {
    const field = renderRow();
    fireEvent.blur(field);
    fireEvent.change(field, { target: { value: "2026-12-03" } }); // before laterMinKey
    fireEvent.blur(field);
    fireEvent.change(field, { target: { value: "" } }); // half typed
    fireEvent.blur(field);
    expect(onPlan).not.toHaveBeenCalled();
    fireEvent.change(field, { target: { value: "2026-12-15" } });
    fireEvent.blur(field);
    expect(onPlan).toHaveBeenCalledTimes(1);
    expect(onPlan).toHaveBeenCalledWith("2026-12-15");
  });

  it("Gregorian: a draft equal to what is saved sends nothing", () => {
    const field = renderRow("2026-12-15");
    fireEvent.change(field, { target: { value: "2026-12-16" } });
    fireEvent.change(field, { target: { value: "2026-12-15" } });
    fireEvent.keyDown(field, { key: "Enter" });
    expect(onPlan).not.toHaveBeenCalled();
  });

  it("Jalali: the one change, a click on the grid, sends at once", () => {
    calendar = "jalali";
    const field = renderRow();
    fireEvent.change(field, { target: { value: "2026-12-20" } });
    expect(onPlan).toHaveBeenCalledTimes(1);
    expect(onPlan).toHaveBeenCalledWith("2026-12-20");
  });
});
