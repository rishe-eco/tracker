import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Plus } from "lucide-react";
import { useCaptureKey } from "~/utils/useCaptureKey";
import CaptureSheet, { type CapturedInfo } from "./CaptureSheet";
import { CAPTURED_EVENT, type CapturedEventDetail } from "./events";

/** How long a capture's confirmation stays (W10): short, no link. */
export const CAPTURE_TOAST_MS = 4000;

/**
 * The top bar of every protected page (build plan PD-4, W1, AC-23): the add
 * control at its end, a "+" on a phone and "+ Add" from `md` up, named "Add".
 * It also owns the capture sheet, `N`, and the confirmation toast, so capture
 * has one host and the one caller (no global toast system, SR3 decision 3).
 */
export default function AppTopBar({ barless = false }: { barless?: boolean } = {}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const openSheet = useCallback(() => setOpen(true), []);
  useCaptureKey(openSheet);

  useEffect(
    () => () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
    },
    []
  );

  const captured = (info: CapturedInfo) => {
    setOpen(false);
    // One toast at a time: a second capture restarts the clock.
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast(info.toast);
    toastTimer.current = setTimeout(() => setToast(null), CAPTURE_TOAST_MS);
    window.dispatchEvent(new CustomEvent<CapturedEventDetail>(CAPTURED_EVENT, { detail: { dateKey: info.dateKey } }));
  };

  return (
    <>
      {/* `barless` is `/session` (AC-73, SR6): no bar is drawn, but N, the sheet and the toast stay. */}
      {!barless && (
        <header
          data-testid="app-top-bar"
          className="flex min-h-12 shrink-0 items-center justify-end border-b bg-background px-3"
        >
          <button
            type="button"
            aria-label={t("rhythm.topBar.add")}
            className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-md px-3 text-sm font-medium hover:bg-muted"
            onClick={openSheet}
          >
            <Plus className="size-5" aria-hidden />
            <span className="hidden md:inline" aria-hidden>
              {t("rhythm.topBar.add")}
            </span>
          </button>
        </header>
      )}
      {open && <CaptureSheet onClose={() => setOpen(false)} onCaptured={captured} />}
      {toast && (
        <div
          role="status"
          data-testid="capture-toast"
          className="fixed inset-x-4 bottom-20 z-40 mx-auto max-w-sm rounded-md border bg-card px-4 py-3 text-sm shadow-lg md:bottom-6"
        >
          {toast}
        </div>
      )}
    </>
  );
}
