import { useEffect, useRef } from "react";

/** Elements where a typed letter belongs to the person, not to a shortcut. */
function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  // The attribute too: jsdom has no isContentEditable.
  if (target.isContentEditable || target.closest('[contenteditable]:not([contenteditable="false"])')) return true;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
}

/**
 * `N` opens quick capture from any protected page (AC-23). Matches the
 * physical key (`event.code === "KeyN"`), never `event.key`: on a Persian
 * layout that key types د, and it must still open the sheet. No modifier, not
 * mid-composition, not a held-down repeat, not while focus is in a text field,
 * and not while any dialog is open (a `[aria-modal="true"]` in the document).
 */
export function useCaptureKey(onOpen: () => void, enabled = true) {
  const openRef = useRef(onOpen);
  openRef.current = onOpen;

  useEffect(() => {
    if (!enabled) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== "KeyN") return;
      if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
      if (e.isComposing || e.repeat || e.defaultPrevented) return;
      if (isTypingTarget(e.target) || isTypingTarget(document.activeElement)) return;
      if (document.querySelector('[aria-modal="true"]')) return;
      e.preventDefault();
      openRef.current();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [enabled]);
}
