/**
 * SR9 item 6: a rhythm `DndContext`'s screen-reader instructions and
 * announcements are the locale's own, say that Enter opens Move up and Move
 * down (or, in the look-ahead, where they live), and name the item's title
 * only — no position, no count (spec §4.9). `t` reads the real locale files,
 * so a missing key or an English string in `fa` fails here.
 */
import { describe, it, expect, vi } from "vitest";
import { renderHook } from "@testing-library/react";
import en from "~/locales/en/common.json";
import fa from "~/locales/fa/common.json";
import { useDndAccessibility } from "~/components/rhythm/useDndAccessibility";

let lang: "en" | "fa" = "en";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, string>) => {
      const tree: any = lang === "en" ? en : fa;
      const str = key.split(".").reduce((o, k) => o?.[k], tree) as string | undefined;
      if (typeof str !== "string") return `MISSING ${key}`;
      return str.replace(/\{\{(\w+)\}\}/g, (_, k) => opts?.[k] ?? "");
    },
  }),
}));

const titleOf = (id: string) => (id === "a1" ? "Call the plumber" : "");
const event = { active: { id: "a1" }, over: { id: "a2" } } as any;

describe("useDndAccessibility", () => {
  for (const locale of ["en", "fa"] as const) {
    it(`gives ${locale}'s instructions and announcements, naming only the item's title`, () => {
      lang = locale;
      const tree: any = locale === "en" ? en : fa;
      const { result } = renderHook(() => useDndAccessibility(titleOf));
      const { screenReaderInstructions, announcements } = result.current;
      expect(screenReaderInstructions.draggable).toBe(tree.rhythm.dnd.instructions);
      expect(screenReaderInstructions.draggable).not.toMatch(/MISSING/);
      const said = [
        announcements.onDragStart!(event),
        announcements.onDragOver!(event),
        announcements.onDragEnd!(event),
        announcements.onDragCancel!(event),
      ] as string[];
      for (const line of said) {
        expect(line).toContain("Call the plumber");
        expect(line).not.toMatch(/MISSING/);
        expect(line).not.toMatch(/\d/); // no position, no count
        expect(line).not.toContain("a2"); // the other row isn't named
      }
      expect(said[0]).toBe(tree.rhythm.dnd.pickedUp.replace("{{title}}", "Call the plumber"));
    });
  }

  it("says in en that Enter opens Move up and Move down, and in fa something else than en", () => {
    expect(en.rhythm.dnd.instructions).toMatch(/Enter/);
    expect(en.rhythm.dnd.instructions).toContain(en.rhythm.today.moveUp);
    expect(en.rhythm.dnd.instructions).toContain(en.rhythm.today.moveDown);
    expect(fa.rhythm.dnd.instructions).toContain(fa.rhythm.today.moveUp);
    expect(fa.rhythm.dnd.instructions).toContain(fa.rhythm.today.moveDown);
    expect(fa.rhythm.dnd.instructions).not.toBe(en.rhythm.dnd.instructions);
  });

  it("the look-ahead's instruction points at the row's menu, not at a keyboard pick-up", () => {
    lang = "en";
    const { result } = renderHook(() => useDndAccessibility(titleOf, "row"));
    expect(result.current.screenReaderInstructions.draggable).toBe(en.rhythm.dnd.instructionsMenu);
    expect(en.rhythm.dnd.instructionsMenu).toContain(en.rhythm.session.lookAheadStep.order);
    expect(en.rhythm.dnd.instructionsMenu).not.toMatch(/Space/);
  });

  // verify SR9: "Order" is the menu's heading, not a button; the buttons are
  // Move up and Move down, so the instruction names them, in both locales.
  it("the look-ahead's instruction names the buttons the menu holds, Move up and Move down", () => {
    for (const tree of [en, fa] as any[]) {
      expect(tree.rhythm.dnd.instructionsMenu).toContain(tree.rhythm.today.moveUp);
      expect(tree.rhythm.dnd.instructionsMenu).toContain(tree.rhythm.today.moveDown);
    }
  });
});
