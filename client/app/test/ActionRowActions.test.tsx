/**
 * The two controls on the right of every action row (feedback item 1) and
 * the hold-to-drag modifiers (item 2): View opens the action with its return
 * state, More holds the rest, neither lets a press reach the row (where it
 * would cross the item out or pick it up), and a dragged row moves only up
 * and down inside its list.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import ActionRowActions from "~/components/rhythm/ActionRowActions";
import { restrictToParentList, restrictToVerticalAxis } from "~/components/rhythm/rowDrag";

const { navigate, mockCall } = vi.hoisted(() => ({
  navigate: vi.fn(),
  mockCall: vi.fn(async (_opts?: any): Promise<any> => ({ deleteAction: { id: "a1" } })),
}));

vi.mock("~/api/useApi", () => ({ useApi: () => ({ call: mockCall }) }));
vi.mock("react-router", () => ({ useNavigate: () => navigate }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: "en", dir: () => "ltr" } }),
  initReactI18next: { type: "3rdParty", init: () => {} },
}));
vi.mock("~/components/notes/NotesModal", () => ({ default: () => <div data-testid="notes-modal" /> }));
vi.mock("~/components/ui/confirm-dialog", () => ({
  ConfirmDialog: ({ open, onConfirm }: any) => (open ? <button onClick={onConfirm}>confirm-delete</button> : null),
}));

const action = { id: "a1", title: "Call the plumber", tbd: null, startTimeOfDay: null };

beforeEach(() => {
  navigate.mockClear();
  mockCall.mockClear();
});

describe("ActionRowActions", () => {
  it("View opens the action with the row's return state", () => {
    render(<ActionRowActions action={action} returnState={{ from: "today" }} />);
    fireEvent.click(screen.getByRole("button", { name: "rhythm.row.viewLabel" }));
    expect(navigate).toHaveBeenCalledWith("/activities/action/a1", { state: { from: "today" } });
  });

  it("View carries a tooltip and a screen-reader name; its text is for wide screens only", () => {
    render(<ActionRowActions action={action} />);
    const view = screen.getByRole("button", { name: "rhythm.row.viewLabel" });
    expect(view.getAttribute("title")).toBe("rhythm.row.viewLabel");
    expect(screen.getByText("rhythm.row.view").className).toContain("hidden sm:inline");
  });

  it("More lists Date and time, Note, the moves it was given, extras, then Delete", () => {
    const remove = vi.fn();
    render(
      <ActionRowActions
        action={action}
        onMoveDown={() => {}}
        extraItems={[{ key: "remove", label: "remove-from-plan", onSelect: remove }]}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: "rhythm.row.moreLabel" }));
    expect(screen.getAllByRole("menuitem").map((b) => b.textContent)).toEqual([
      "rhythm.row.dateTime",
      "rhythm.row.note",
      "rhythm.today.moveDown",
      "remove-from-plan",
      "rhythm.row.delete",
    ]);
    fireEvent.click(screen.getByRole("menuitem", { name: "remove-from-plan" }));
    expect(remove).toHaveBeenCalledOnce();
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("no press on View or More reaches the row", () => {
    const row = { pointer: vi.fn(), mouse: vi.fn(), touch: vi.fn(), key: vi.fn(), click: vi.fn() };
    render(
      <div onPointerDown={row.pointer} onMouseDown={row.mouse} onTouchStart={row.touch} onKeyDown={row.key}>
        <ActionRowActions action={action} />
      </div>
    );
    for (const name of ["rhythm.row.viewLabel", "rhythm.row.moreLabel"]) {
      const button = screen.getByRole("button", { name });
      fireEvent.pointerDown(button);
      fireEvent.mouseDown(button);
      fireEvent.touchStart(button);
      fireEvent.keyDown(button, { key: " ", code: "Space" });
    }
    expect(row.pointer).not.toHaveBeenCalled();
    expect(row.mouse).not.toHaveBeenCalled();
    expect(row.touch).not.toHaveBeenCalled();
    expect(row.key).not.toHaveBeenCalled();
  });

  it("Delete asks first, then deletes and tells the row; a failed delete says Not saved.", async () => {
    const onDeleted = vi.fn();
    mockCall.mockResolvedValueOnce(null);
    render(<ActionRowActions action={action} onDeleted={onDeleted} />);
    fireEvent.click(screen.getByRole("button", { name: "rhythm.row.moreLabel" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "rhythm.row.delete" }));
    fireEvent.click(screen.getByText("confirm-delete"));
    await screen.findByText("rhythm.notSaved.message");
    expect(onDeleted).not.toHaveBeenCalled();

    fireEvent.click(screen.getByText("rhythm.notSaved.tryAgain"));
    fireEvent.click(screen.getByText("confirm-delete"));
    await waitFor(() => expect(onDeleted).toHaveBeenCalledWith("a1"));
    expect(mockCall.mock.calls[1][0].variables).toEqual({ id: "a1" });
  });

  it("Note opens the notes for the action", () => {
    render(<ActionRowActions action={action} />);
    fireEvent.click(screen.getByRole("button", { name: "rhythm.row.moreLabel" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "rhythm.row.note" }));
    expect(screen.getByTestId("notes-modal")).not.toBeNull();
  });
});

describe("row drag modifiers", () => {
  const rect = (top: number, height: number) =>
    ({ top, bottom: top + height, height, left: 0, right: 100, width: 100 }) as any;
  const args = (y: number) =>
    ({
      transform: { x: 40, y, scaleX: 1, scaleY: 1 },
      draggingNodeRect: rect(100, 40),
      containerNodeRect: rect(50, 200),
    }) as any;

  it("keeps the row on the vertical axis", () => {
    expect(restrictToVerticalAxis(args(10))).toEqual({ x: 0, y: 10, scaleX: 1, scaleY: 1 });
  });

  it("keeps the row inside its list, top and bottom", () => {
    expect(restrictToParentList(args(-200)).y).toBe(-50); // its top stops at the list's top
    expect(restrictToParentList(args(500)).y).toBe(110); // its bottom stops at the list's bottom
    expect(restrictToParentList(args(30)).y).toBe(30);
  });
});
