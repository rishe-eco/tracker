import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import type { Announcements, ScreenReaderInstructions } from "@dnd-kit/core";

/**
 * The `accessibility` prop for a rhythm `DndContext` (build plan §5 SR9
 * item 6): the locale's own instructions and announcements in place of
 * dnd-kit's English defaults. The instruction names all three ways to move a
 * row (feedback item 2): hold and drag, Space and the arrow keys on the
 * focused row, and Move up and Move down in the row's More menu.
 * Announcements name the item's title and nothing else: no position and no
 * count (spec §4.9, `rhythmFences.unit.test.ts`).
 */
export function useDndAccessibility(titleOf: (id: string) => string) {
  const { t } = useTranslation();
  return useMemo(() => {
    const name = (id: string | number) => titleOf(String(id));
    const screenReaderInstructions: ScreenReaderInstructions = {
      draggable: t("rhythm.dnd.instructions"),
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
  }, [t, titleOf]);
}
