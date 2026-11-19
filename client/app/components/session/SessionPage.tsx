import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "~/components/ui/button";
import { Skeleton } from "~/components/ui/skeleton";
import { useApi } from "~/api/useApi";
import {
  COMPLETE_LOOK_BACK,
  CONFIRM_CROSSED,
  GET_RHYTHM_SESSION,
  GET_RHYTHM_STATUS,
  SET_DONT_ASK,
  START_SESSION,
} from "~/api/queries";
import NotSavedLine from "~/components/rhythm/NotSavedLine";
import { useRetryableSave } from "~/utils/useRetryableSave";
import { addDaysToDateKey, parseDateOnly, toLocalDateString } from "~/utils/dateUtils";
import { useAppDate } from "~/i18n/useAppDate";
import SessionHeader, { reachedStep, type ShownStep } from "./SessionHeader";
import GapCard from "./GapCard";
import LookBackRow from "./LookBackRow";
import DontAskToast from "./DontAskToast";
import LookAheadStep from "./LookAheadStep";
import WhenWhereStep from "./WhenWhereStep";
import { isAnswered, type SessionDay, type SessionView } from "./types";

type DontAsked = { actionId: string; title: string };

/**
 * `/session` (build plan §5 SR6, spec §4.4, §4.5): its own page with no app
 * navigation, a header, the look-back, and (SR7) the look-ahead and When and
 * where. The view is the server's: the page
 * starts (or continues) the open session on mount and reads it again after
 * each write, so what is on screen is what is stored (AC-30). Leaving never
 * asks, and nothing here is a count (§4.9).
 */
export default function SessionPage() {
  const { t } = useTranslation();
  const { fmt } = useAppDate();
  const { call } = useApi();
  // The client's day, fixed for this visit: the server's range and bounds
  // count from the day the session is continued (AC-28).
  const [todayKey] = useState(() => toLocalDateString(new Date()));

  const [view, setView] = useState<SessionView | null>(null);
  const [spacingDays, setSpacingDays] = useState(3);
  const [loadFailed, setLoadFailed] = useState(false);
  const [shown, setShown] = useState<ShownStep | null>(null);
  const [openRows, setOpenRows] = useState<Set<string>>(new Set());
  const [dimmed, setDimmed] = useState<Set<string>>(new Set());
  const [toast, setToast] = useState<DontAsked | null>(null);

  const confirmSave = useRetryableSave<any>();
  const completeSave = useRetryableSave<any>();

  const load = useCallback(async () => {
    setLoadFailed(false);
    const [started, status] = await Promise.all([
      call({ query: START_SESSION, variables: { todayKey } }),
      call({ query: GET_RHYTHM_STATUS, variables: { todayKey } }),
    ]);
    if (!started?.startSession || !status?.rhythmStatus) {
      setLoadFailed(true);
      return;
    }
    setSpacingDays(status.rhythmStatus.spacingDays);
    setView(started.startSession);
    // Opens at the first step not completed, with no notice (W21).
    setShown((prev) => prev ?? reachedStep(started.startSession.step));
  }, [call, todayKey]);

  useEffect(() => {
    load();
    // StrictMode's second start is safe: the server keeps one open session (AC-29).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Read the stored session again. A failed read keeps what is on screen. */
  const refresh = useCallback(async () => {
    const res = await call({ query: GET_RHYTHM_SESSION, variables: { todayKey } });
    if (res?.rhythmSession) setView(res.rhythmSession);
  }, [call, todayKey]);

  // Today to the day before the pre-filled next date (AC-65).
  const chipKeys = useMemo(
    () => Array.from({ length: spacingDays }, (_, i) => addDaysToDateKey(todayKey, i)),
    [todayKey, spacingDays]
  );

  const rowKey = (dateKey: string, actionId: string) => `${dateKey}:${actionId}`;
  const setRowOpen = (key: string, open: boolean) =>
    setOpenRows((prev) => {
      const next = new Set(prev);
      if (open) next.add(key);
      else next.delete(key);
      return next;
    });

  const dayHeading = (dateKey: string) => fmt(parseDateOnly(dateKey), "weekdayDayMonth");

  // ── "Don't ask": the row stays, dimmed, while the undo shows (W18) ──────
  const onDontAsked = (dateKey: string, actionId: string, title: string) => {
    setDimmed((prev) => new Set(prev).add(rowKey(dateKey, actionId)));
    setToast({ actionId, title });
  };
  const closeToast = async () => {
    setToast(null);
    await refresh();
    setDimmed(new Set());
  };
  const undoDontAsk = async () => {
    if (!view || !toast) return;
    const { actionId } = toast;
    const res = await call({ query: SET_DONT_ASK, variables: { sessionId: view.id, actionId, on: false, todayKey } });
    if (res === null) return; // the toast stays; the person can tap Undo again
    setDimmed((prev) => {
      const next = new Set(prev);
      for (const k of prev) if (k.endsWith(`:${actionId}`)) next.delete(k);
      return next;
    });
    setToast(null);
    await refresh();
  };

  // ── The step's own saves (S13) ──────────────────────────────────────────
  const confirmThese = async () => {
    if (!view) return;
    const res = await confirmSave.save(() => call({ query: CONFIRM_CROSSED, variables: { sessionId: view.id } }));
    if (res !== null) await refresh();
  };

  const completeLookBack = async () => {
    if (!view) return;
    // Past the look-back already: the foot only goes on (SR4 records once).
    if (view.lookBackFinishedAt) {
      setShown("lookAhead");
      return;
    }
    const res = await completeSave.save(() => call({ query: COMPLETE_LOOK_BACK, variables: { sessionId: view.id } }));
    if (res === null) return;
    await refresh();
    setShown("lookAhead");
  };

  const reached = view ? reachedStep(view.step) : null;
  const current = shown ?? reached ?? "lookBack";

  // ── Look back: grouped by whether the item was crossed out (W33) ────────
  const split = useMemo(() => {
    const days = view?.days ?? [];
    const part = (crossed: boolean): SessionDay[] =>
      days
        .map((d) => ({ dateKey: d.dateKey, items: d.items.filter((i) => i.crossed === crossed) }))
        .filter((d) => d.items.length > 0);
    return { crossed: part(true), rest: part(false) };
  }, [view]);

  const hasPrefilled = (view?.days ?? []).some((d) => d.items.some((i) => i.prefilled));
  const hasItems = (view?.days ?? []).some((d) => d.items.length > 0);
  const allAnswered = hasItems && (view?.days ?? []).every((d) => d.items.every(isAnswered));
  const gapUndecided = !!view?.gap && view.gapChoice === null;
  // The foot offers Look ahead when nothing is left to answer, or when the
  // look-back is already complete; otherwise Skip the rest (W17).
  const finishedBack = !!view?.lookBackFinishedAt;
  const footPrimary = finishedBack || (allAnswered && !gapUndecided);

  const renderDays = (days: SessionDay[]) =>
    days.map((day) => (
      <div key={day.dateKey} className="space-y-1">
        <h3 className="text-sm font-semibold text-muted-foreground">{dayHeading(day.dateKey)}</h3>
        <ul className="space-y-2">
          {day.items.map((item) => {
            const key = rowKey(day.dateKey, item.action.id);
            return (
              <LookBackRow
                key={key}
                item={item}
                dateKey={day.dateKey}
                sessionId={view!.id}
                todayKey={todayKey}
                chipKeys={chipKeys}
                call={call as any}
                open={openRows.has(key)}
                onOpenChange={(o) => setRowOpen(key, o)}
                onChanged={refresh}
                onDontAsked={() => onDontAsked(day.dateKey, item.action.id, item.action.title)}
                dimmed={dimmed.has(key)}
              />
            );
          })}
        </ul>
      </div>
    ));

  let body: ReactNode;
  if (loadFailed) {
    body = (
      <div className="space-y-3" data-testid="session-load-error">
        <p className="text-sm text-muted-foreground">{t("rhythm.session.loadError")}</p>
        <Button variant="outline" className="h-auto min-h-11" onClick={() => load()}>
          {t("rhythm.session.tryAgain")}
        </Button>
      </div>
    );
  } else if (!view) {
    body = (
      <div className="space-y-3" aria-busy="true">
        <Skeleton className="h-6 w-40" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  } else if (current === "lookBack") {
    body = (
      <div className="space-y-6" data-testid="look-back">
        <GapCard view={view} call={call as any} onChanged={refresh} />

        {!hasItems && (
          <p className="text-sm text-muted-foreground" data-testid="look-back-empty">
            {t("rhythm.session.empty")}
          </p>
        )}

        {split.crossed.length > 0 && (
          <section className="space-y-3">
            <h2 className="text-base font-semibold">{t("rhythm.session.crossedOut")}</h2>
            {renderDays(split.crossed)}
            {hasPrefilled && (
              <div className="space-y-1">
                <Button className="h-auto min-h-11" onClick={confirmThese} loading={confirmSave.saving}>
                  {t("rhythm.session.confirmThese")}
                </Button>
                {confirmSave.failed && <NotSavedLine className="py-1.5" onRetry={confirmThese} />}
              </div>
            )}
          </section>
        )}

        {split.rest.length > 0 && (
          <section className="space-y-3">
            {split.crossed.length > 0 && <h2 className="text-base font-semibold">{t("rhythm.session.notCrossed")}</h2>}
            {renderDays(split.rest)}
          </section>
        )}

        <div className="space-y-1 border-t pt-4">
          {!hasItems && !gapUndecided && !finishedBack ? (
            <Button className="h-auto min-h-11" onClick={completeLookBack} loading={completeSave.saving}>
              {t("rhythm.session.continue")}
            </Button>
          ) : footPrimary ? (
            <Button className="h-auto min-h-11" onClick={completeLookBack} loading={completeSave.saving}>
              {t("rhythm.session.lookAhead")}
            </Button>
          ) : (
            <button
              type="button"
              className="inline-flex min-h-11 items-center text-sm text-muted-foreground underline hover:no-underline"
              onClick={completeLookBack}
            >
              {t("rhythm.session.skipRest")}
            </button>
          )}
          {completeSave.failed && <NotSavedLine className="py-1.5" onRetry={completeLookBack} />}
        </div>
      </div>
    );
  } else if (current === "lookAhead") {
    // Mounted fresh on each showing, so its view is read fresh (SR7 decision 2).
    body = (
      <LookAheadStep
        sessionId={view.id}
        todayKey={todayKey}
        onDone={async () => {
          await refresh();
          setShown("whenWhere");
        }}
      />
    );
  } else {
    body = <WhenWhereStep sessionId={view.id} todayKey={todayKey} />;
  }

  return (
    <main className="flex-1 overflow-y-auto">
      <div className="mx-auto w-full max-w-2xl space-y-6 px-4 py-3">
        <SessionHeader reached={reached} shown={current} onShow={setShown} />
        {body}
      </div>
      {toast && (
        <DontAskToast key={toast.actionId} title={toast.title} onUndo={undoDontAsk} onExpire={closeToast} />
      )}
    </main>
  );
}

