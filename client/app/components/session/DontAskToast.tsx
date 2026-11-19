import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { UNDO_MS } from "~/components/focus/UndoToast";

type Props = {
  title: string;
  onUndo: () => void;
  /** The five seconds ran out: the "Don't ask" is final and the row goes. */
  onExpire: () => void;
};

/**
 * "Won't ask about "<title>" again. Undo" (W18, W34): one at a time, local to
 * the session page. The parent keys it by action, so a second "Don't ask"
 * remounts it and the clock restarts. The row stays in view, dimmed, while it
 * shows.
 */
export default function DontAskToast({ title, onUndo, onExpire }: Props) {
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
      data-testid="dont-ask-toast"
      className="fixed inset-x-4 bottom-6 z-40 mx-auto flex max-w-sm items-center justify-between gap-3 rounded-md border bg-card px-4 py-3 text-sm shadow-lg"
    >
      <span className="min-w-0 break-words">{t("rhythm.session.dontAskToast", { title })}</span>
      <button
        type="button"
        className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center font-medium text-primary hover:underline"
        onClick={onUndo}
      >
        {t("rhythm.session.undo")}
      </button>
    </div>
  );
}
