import { Link } from "react-router";
import { useTranslation } from "react-i18next";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { cn } from "~/lib/utils";
import type { SessionStep } from "./types";

export type ShownStep = "lookBack" | "lookAhead" | "whenWhere";

const STEPS: Array<{ id: ShownStep; key: string }> = [
  { id: "lookBack", key: "lookBack" },
  { id: "lookAhead", key: "lookAhead" },
  { id: "whenWhere", key: "whenWhere" },
];

/** The step the session itself is at: the first not completed (W21). */
export function reachedStep(step: SessionStep | null): ShownStep {
  return step === "finish" ? "whenWhere" : (step ?? "lookBack");
}

type Props = {
  /** How far the session has got; null while it loads or failed. */
  reached: ShownStep | null;
  shown: ShownStep;
  onShow: (step: ShownStep) => void;
};

/**
 * The session's header (W25, W32): "← Today", the three step names, and
 * "Saved as you go", muted. A step the session is past is a link back to it
 * until Finish; the one on screen and the ones ahead are plain names. The
 * header is drawn while the session loads and when it fails, so the way back
 * to Today is always there (W28).
 */
export default function SessionHeader({ reached, shown, onShow }: Props) {
  const { t, i18n } = useTranslation();
  const Arrow = i18n.dir?.() === "rtl" ? ArrowRight : ArrowLeft;
  const reachedIdx = reached ? STEPS.findIndex((s) => s.id === reached) : -1;

  return (
    <header className="space-y-1" data-testid="session-header">
      <div className="flex flex-wrap items-center justify-between gap-x-4">
        <Link to="/today" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium hover:underline">
          <Arrow className="size-4" aria-hidden />
          {t("rhythm.session.backToToday")}
        </Link>
        <p className="text-sm text-muted-foreground">{t("rhythm.session.savedAsYouGo")}</p>
      </div>
      <h1 className="sr-only">{t("rhythm.session.title")}</h1>
      <nav aria-label={t("rhythm.session.stepsLabel")} className="flex flex-wrap items-center gap-x-4">
        {STEPS.map((s, i) => {
          const name = t(`rhythm.session.steps.${s.key}`);
          const here = s.id === shown;
          if (i < reachedIdx && !here) {
            return (
              <button
                key={s.id}
                type="button"
                className="inline-flex min-h-11 items-center text-sm font-medium text-primary underline hover:no-underline"
                onClick={() => onShow(s.id)}
              >
                {name}
              </button>
            );
          }
          return (
            <span
              key={s.id}
              aria-current={here ? "step" : undefined}
              className={cn("inline-flex min-h-11 items-center text-sm", here ? "font-semibold" : "text-muted-foreground")}
            >
              {name}
            </span>
          );
        })}
      </nav>
    </header>
  );
}
