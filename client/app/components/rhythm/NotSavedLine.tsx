import { useTranslation } from "react-i18next";

type Props = {
  onRetry: () => void;
};

/**
 * "Not saved." + **Try again** (build plan W29, D-5, S9): the shared failure
 * line every later stage's own save uses. Amber, never red (§4.9) — a failed
 * save is recoverable, not an error to alarm over.
 */
export default function NotSavedLine({ onRetry }: Props) {
  const { t } = useTranslation();
  return (
    <p role="alert" className="flex items-center gap-2 text-sm text-amber-600">
      <span>{t("rhythm.notSaved.message")}</span>
      <button type="button" className="font-medium underline hover:no-underline" onClick={onRetry}>
        {t("rhythm.notSaved.tryAgain")}
      </button>
    </p>
  );
}
