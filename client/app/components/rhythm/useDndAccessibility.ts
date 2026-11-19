import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import type { Announcements, ScreenReaderInstructions } from "@dnd-kit/core";

/**
 * The `accessibility` prop for a rhythm `DndContext` (build plan §5 SR9
 * item 6): the locale's own instructions and announcements in place of
 * dnd-kit's English defaults, which promise a keyboard pick-up (Space, then
 * the arrow keys) that these lists don't have — only a `PointerSensor`.
 *
 * `menu` picks the instruction for where Move up and Move down live: on
 * Today the handle itself opens them; in the look-ahead they sit under the
 * row's "⋯" (Order). Announcements name the item's title and nothing else:
 * no position and no count (spec §4.9, `rhythmFences.unit.test.ts`).
 */
export function useDndAccessibility(titleOf: (id: string) => string, menu: "handle" | "row" = "handle") {
  const { t } = useTranslation();
  return useMemo(() => {
    const name = (id: string | number) => titleOf(String(id));
    const screenReaderInstructions: ScreenReaderInstructions = {
      draggable: t(menu === "handle" ? "rhythm.dnd.instructions" : "rhythm.dnd.instructionsMenu"),
    };
    const announcements: Announcements = {
      onDragStart: ({ active }) => t("rhythm.dnd.pickedUp", { title: name(active.id) }),
      onDragOver: ({ active }) => t("rhythm.dnd.movedOver", { title: name(active.id) }),
      onDragEnd: ({ active }) => t("rhythm.dnd.dropped", { title: name(active.id) }),
      onDragCancel: ({ active }) => t("rhythm.dnd.cancelled", { title: name(active.id) }),
    };
    return { screenReaderInstructions, announcements };
    // titleOf closes over the page's rows; it changes with them.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t, menu, titleOf]);
}
