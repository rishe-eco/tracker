import { useTranslation } from "react-i18next";
import { cn } from "~/lib/utils";

type Props = {
  onRetry: () => void;
  /** Extra classes on the line: the session screens give it room for the retry control's 44 px reach. */
  className?: string;
};

/**
 * "Not saved." + **Try again** (build plan W29, D-5, S9): the shared failure
 * line every later stage's own save uses. Amber, never red (§4.9) — a failed
 * save is recoverable, not an error to alarm over.
 */
export default function NotSavedLine({ onRetry, className }: Props) {
  const { t } = useTranslation();
  return (
    <p role="alert" className={cn("flex items-center gap-2 text-sm text-amber-600", className)}>
      <span>{t("rhythm.notSaved.message")}</span>
      {/* The ::before widens the hit area to 44 px (PD-16) without moving the line. */}
      <button
        type="button"
        className="relative font-medium underline before:absolute before:-inset-x-2 before:-inset-y-3 before:content-[''] hover:no-underline"
        onClick={onRetry}
      >
        {t("rhythm.notSaved.tryAgain")}
      </button>
    </p>
  );
}
