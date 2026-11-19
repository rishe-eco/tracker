import { useCallback, useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Skeleton } from "~/components/ui/skeleton";
import { useApi } from "~/api/useApi";
import { FINISH_SESSION, GET_RHYTHM_LOOK_AHEAD, SET_WHEN_WHERE } from "~/api/queries";
import NotSavedLine from "~/components/rhythm/NotSavedLine";
import { buildIcs, downloadIcs } from "~/lib/ics";
import { parseDateOnly } from "~/utils/dateUtils";
import { useAppDate } from "~/i18n/useAppDate";
import { useRetryableSave } from "~/utils/useRetryableSave";
import SessionToast from "./SessionToast";
import type { LookAheadView } from "./types";

/** The place's limit (build plan §6.4, AC-46). */
export const PLACE_MAX = 80;

type Props = {
  sessionId: string;
  /** The day the session is continued (PD-8). */
  todayKey: string;
};

/**
 * When and where (build plan §5 SR7, spec §4.7, plate 8): two optional fields,
 * an optional calendar file, and Finish. The next date is the look-ahead's
 * stored one, read here, which is what Finish writes and what the `.ics` names.
 * Time and place are saved together, when a field is left and again at Finish
 * (an omitted field clears it, SR5 call 10). A failed save or Finish keeps the
 * step, amber, with Try again (S13, AC-69).
 */
export default function WhenWhereStep({ sessionId, todayKey }: Props) {
  const { t } = useTranslation();
  const { fmt } = useAppDate();
  const { call } = useApi();
  const navigate = useNavigate();

  const [view, setView] = useState<LookAheadView | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [when, setWhen] = useState("");
  const [place, setPlace] = useState("");
  const [toast, setToast] = useState<{ id: number } | null>(null);
  const fieldsSave = useRetryableSave<any>();
  const finishSave = useRetryableSave<any>();
  const saved = useRef({ when: "", place: "" });
  const toastId = useRef(0);
  const limitId = useId();

  const load = useCallback(async () => {
    setLoadFailed(false);
    const res = await call({ query: GET_RHYTHM_LOOK_AHEAD, variables: { sessionId, todayKey } });
    const next = res?.rhythmLookAhead as LookAheadView | undefined;
    if (!next) {
      setLoadFailed(true);
      return;
    }
    setView(next);
    setWhen(next.whenTime ?? "");
    setPlace(next.place ?? "");
    saved.current = { when: next.whenTime ?? "", place: next.place ?? "" };
  }, [call, sessionId, todayKey]);

  useEffect(() => {
    load();
    // Mounted fresh on each showing of the step.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Saves time and place together if either changed since the last save. Null: it failed. */
  const persist = async (): Promise<{ ok: true } | null> => {
    const placeValue = place.trim();
    if (when === saved.current.when && placeValue === saved.current.place.trim()) return { ok: true };
    const res = await call({
      query: SET_WHEN_WHERE,
      variables: { sessionId, whenTime: when === "" ? null : when, place: placeValue === "" ? null : placeValue },
    });
    if (res === null) return null;
    saved.current = { when, place: placeValue };
    return { ok: true };
  };

  const saveFields = () => fieldsSave.save(persist);

  const finish = async () => {
    const res = await finishSave.save(async () => {
      if ((await persist()) === null) return null;
      return call({ query: FINISH_SESSION, variables: { sessionId, todayKey } });
    });
    if (res !== null) navigate("/");
  };

  const addToCalendar = () => {
    if (!view) return;
    const text = buildIcs({
      dateKey: view.nextDateKey,
      time: when || null,
      place,
      summary: t("rhythm.session.whenWhere.eventTitle"),
      now: new Date(),
    });
    downloadIcs(text, "tracker-session.ics");
    toastId.current += 1;
    setToast({ id: toastId.current });
  };

  if (loadFailed) {
    return (
      <div className="space-y-3" data-testid="when-where-error">
        <p className="text-sm text-muted-foreground">{t("rhythm.session.loadError")}</p>
        <Button variant="outline" className="h-auto min-h-11" onClick={load}>
          {t("rhythm.session.tryAgain")}
        </Button>
      </div>
    );
  }
  if (!view) {
    return (
      <div className="space-y-3" aria-busy="true">
        <Skeleton className="h-6 w-56" />
        <Skeleton className="h-11 w-full" />
        <Skeleton className="h-11 w-full" />
      </div>
    );
  }

  return (
    <div className="space-y-6" data-testid="when-where">
      <div className="space-y-1">
        <h2 className="text-base font-semibold">{t("rhythm.session.whenWhere.prompt")}</h2>
        <p className="text-sm text-muted-foreground">{fmt(parseDateOnly(view.nextDateKey), "weekdayDayMonth")}</p>
      </div>

      <div className="space-y-4">
        <label className="block space-y-1">
          <span className="text-sm font-medium">{t("rhythm.session.whenWhere.when")}</span>
          <Input
            type="time"
            dir="ltr"
            className="min-h-11"
            value={when}
            onChange={(e) => setWhen(e.target.value)}
            onBlur={saveFields}
          />
        </label>
        <div className="space-y-1">
          <label className="block space-y-1">
            <span className="text-sm font-medium">{t("rhythm.session.whenWhere.where")}</span>
            <Input
              className="min-h-11"
              maxLength={PLACE_MAX}
              autoComplete="off"
              aria-describedby={place.length >= PLACE_MAX ? limitId : undefined}
              value={place}
              onChange={(e) => setPlace(e.target.value.slice(0, PLACE_MAX))}
              onBlur={saveFields}
            />
          </label>
          {place.length >= PLACE_MAX && (
            <p id={limitId} className="text-sm text-muted-foreground">
              {t("rhythm.session.whenWhere.placeLimit")}
            </p>
          )}
        </div>
        {fieldsSave.failed && <NotSavedLine className="py-1.5" onRetry={saveFields} />}
      </div>

      <div className="space-y-3 border-t pt-4">
        <button
          type="button"
          className="min-h-11 rounded-md border border-input bg-background px-3 text-sm font-medium hover:bg-muted"
          onClick={addToCalendar}
        >
          {t("rhythm.session.whenWhere.addToCalendar")}
        </button>
        <div className="space-y-1">
          <Button className="h-auto min-h-11" onClick={finish} loading={finishSave.saving}>
            {t("rhythm.session.whenWhere.finish")}
          </Button>
          {finishSave.failed && <NotSavedLine className="py-1.5" onRetry={finish} />}
        </div>
      </div>

      {toast && (
        <SessionToast key={toast.id} message={t("rhythm.session.whenWhere.downloaded")} onExpire={() => setToast(null)} />
      )}
    </div>
  );
}
