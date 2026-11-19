import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { UNDO_MS } from "~/components/focus/UndoToast";

type Props = {
  message: string;
  /** With it, the toast offers Undo; without, it is a plain notice (W10). */
  onUndo?: () => void;
  /** The few seconds ran out. */
  onExpire: () => void;
};

/**
 * The look-ahead's one-at-a-time notice (W10, W37): "Removed "x". Undo", "Let
 * them go. Undo", "Calendar file downloaded." The parent keys it, so a second
 * notice remounts it and restarts the clock. No link, no count.
 */
export default function SessionToast({ message, onUndo, onExpire }: Props) {
  const { t } = useTranslation();

  useEffect(() => {
    const id = setTimeout(onExpire, UNDO_MS);
    return () => clearTimeout(id);
    // The timer belongs to this mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div
      role="status"
      data-testid="session-toast"
      className="fixed inset-x-4 bottom-6 z-40 mx-auto flex max-w-sm items-center justify-between gap-3 rounded-md border bg-card px-4 py-3 text-sm shadow-lg"
    >
      <span className="min-w-0 break-words">{message}</span>
      {onUndo && (
        <button
          type="button"
          className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center font-medium text-primary hover:underline"
          onClick={onUndo}
        >
          {t("rhythm.session.undo")}
        </button>
      )}
    </div>
  );
}
