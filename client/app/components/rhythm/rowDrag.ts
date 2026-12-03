import { useEffect, useState, type CSSProperties } from "react";
import {
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type Modifier,
} from "@dnd-kit/core";
import { sortableKeyboardCoordinates, useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";

/**
 * Hold-to-drag for Today and the look-ahead (feedback item 2): the whole row
 * is the handle. A touch picks the row up after 250 ms of holding still, so a
 * swipe still scrolls the page; a mouse picks it up after a few pixels, so a
 * click on the title still crosses it out. The keyboard picks it up with
 * Space on the focused row.
 */
export function useRowDragSensors() {
  return useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );
}

/** The row moves only up and down. */
export const restrictToVerticalAxis: Modifier = ({ transform }) => ({ ...transform, x: 0 });

/**
 * The row stays inside its own list: dnd-kit's `restrictToParentElement`,
 * written out here rather than adding `@dnd-kit/modifiers` for ten lines.
 */
export const restrictToParentList: Modifier = ({ containerNodeRect, draggingNodeRect, transform }) => {
  if (!draggingNodeRect || !containerNodeRect) return transform;
  const next = { ...transform };
  if (draggingNodeRect.top + transform.y <= containerNodeRect.top) {
    next.y = containerNodeRect.top - draggingNodeRect.top;
  } else if (draggingNodeRect.bottom + transform.y >= containerNodeRect.top + containerNodeRect.height) {
    next.y = containerNodeRect.top + containerNodeRect.height - draggingNodeRect.bottom;
  }
  return next;
};

export const rowDragModifiers = [restrictToVerticalAxis, restrictToParentList];

/** A short buzz on pickup, where the phone has one; elsewhere nothing. */
export function vibrateOnPickup() {
  try {
    navigator.vibrate?.(10);
  } catch {
    // Some browsers throw rather than ignore it before a user gesture.
  }
}

export function usePrefersReducedMotion(): boolean {
  const query = "(prefers-reduced-motion: reduce)";
  const [reduced, setReduced] = useState(
    () => typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia(query).matches
  );
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia(query);
    const onChange = () => setReduced(mq.matches);
    mq.addEventListener?.("change", onChange);
    return () => mq.removeEventListener?.("change", onChange);
  }, []);
  return reduced;
}

/**
 * `useSortable` for a whole row. The row is also the keyboard activator, so
 * Space or Enter on a button inside it (the title, View, More) does that
 * button's job and never picks the row up. `role` is dropped from dnd-kit's
 * attributes: the row stays a list item, since it holds buttons of its own.
 */
export function useSortableRow(id: string) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id,
  });
  const reduced = usePrefersReducedMotion();
  const { role: _role, ...rowAttributes } = attributes;
  const lifted = isDragging && !reduced && transform ? { ...transform, scaleX: 1.02, scaleY: 1.02 } : transform;
  const style: CSSProperties = {
    transform: CSS.Transform.toString(lifted),
    transition: reduced ? undefined : transition,
  };
  return {
    ref: (el: HTMLElement | null) => {
      setNodeRef(el);
      setActivatorNodeRef(el);
    },
    style,
    rowProps: { ...rowAttributes, ...listeners },
    isDragging,
    /** Classes for the row itself: no text selection or long-press menu, and the lift while dragging. */
    rowClassName: [
      "select-none [-webkit-touch-callout:none] [touch-action:manipulation] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
      isDragging ? (reduced ? "z-10" : "z-10 shadow-lg transition-shadow") : "",
    ].join(" "),
  };
}
