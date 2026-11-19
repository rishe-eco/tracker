import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { SET_GAP_CHOICE } from "~/api/queries";
import NotSavedLine from "~/components/rhythm/NotSavedLine";
import { useRetryableSave } from "~/utils/useRetryableSave";
import { parseDateOnly } from "~/utils/dateUtils";
import { useAppDate } from "~/i18n/useAppDate";
import type { SessionGapChoice, SessionView } from "./types";

type Props = {
  view: SessionView;
  call: (args: { query: string; variables: Record<string, unknown> }) => Promise<any>;
  onChanged: () => Promise<void>;
};

/**
 * The gap block (build plan §5 SR6, W20, W35, plate 6): two dates and nothing
 * else (AC-61), a neutral card, never amber. Not tracked shrinks it to a
 * dimmed line whose "change" stays until the session ends (decision 2); Fill
 * in removes it, and its days open as ordinary days. A gap answered day by
 * day can't be switched to Not tracked, so there is no "change" there
 * (decision 1).
 */
export default function GapCard({ view, call, onChanged }: Props) {
  const { t } = useTranslation();
  const { fmt } = useAppDate();
  const { save, failed } = useRetryableSave<any>();
  const last = useRef<SessionGapChoice | null>(null);

  if (!view.gap || view.gapChoice === "fillIn") return null;

  const range = t("rhythm.session.gap.range", {
    from: fmt(parseDateOnly(view.gap.fromKey), "dayMonth"),
    to: fmt(parseDateOnly(view.gap.toKey), "dayMonth"),
  });

  const choose = async (choice: SessionGapChoice | null) => {
    last.current = choice;
    const res = await save(() => call({ query: SET_GAP_CHOICE, variables: { sessionId: view.id, choice } }));
    if (res !== null) await onChanged();
  };
  const notSaved = failed ? <NotSavedLine className="py-1.5" onRetry={() => choose(last.current)} /> : null;

  if (view.gapChoice === "notTracked") {
    return (
      <div data-testid="gap-line" className="space-y-1">
        <div className="flex min-h-11 flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
          <span>{range}</span>
          <span>{t("rhythm.session.gap.notTrackedLine")}</span>
          <span aria-hidden>·</span>
          <button
            type="button"
            className="inline-flex min-h-11 min-w-11 items-center justify-center font-medium underline hover:no-underline"
            onClick={() => choose(null)}
          >
            {t("rhythm.session.change")}
          </button>
        </div>
        {notSaved}
      </div>
    );
  }

  return (
    <section data-testid="gap-card" className="space-y-3 rounded-md border bg-muted/40 p-3">
      <p className="text-sm font-medium">{range}</p>
      <p className="text-sm text-muted-foreground">{t("rhythm.session.gap.line")}</p>
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          className="min-h-11 rounded-md border border-input bg-background px-3 text-sm font-medium hover:bg-muted"
          onClick={() => choose("notTracked")}
        >
          {t("rhythm.session.gap.notTracked")}
        </button>
        <button
          type="button"
          className="min-h-11 rounded-md border border-input bg-background px-3 text-sm font-medium hover:bg-muted"
          onClick={() => choose("fillIn")}
        >
          {t("rhythm.session.gap.fillIn")}
        </button>
      </div>
      {notSaved}
    </section>
  );
}
