import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { DndContext, closestCenter, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { ChevronDown, ChevronRight, Plus } from "lucide-react";
import { Button } from "~/components/ui/button";
import { Skeleton } from "~/components/ui/skeleton";
import { useApi } from "~/api/useApi";
import {
  COMPLETE_LOOK_AHEAD,
  GET_RHYTHM_LOOK_AHEAD,
  GET_TIME_THEMES_FOR_DATE,
  LET_ALL_GO,
  MARK_SHOWN,
  ORDER_DAY,
  PLAN_ITEM,
  REMOVE_ITEM,
  RUN_ACTION_GATHERING,
  SET_NEXT_DATE,
} from "~/api/queries";
import CaptureSheet, { type CapturedInfo } from "~/components/capture/CaptureSheet";
import { CAPTURED_EVENT, type CapturedEventDetail } from "~/components/capture/events";
import NotSavedLine from "~/components/rhythm/NotSavedLine";
import { useDndAccessibility } from "~/components/rhythm/useDndAccessibility";
import { rowDragModifiers, useRowDragSensors, vibrateOnPickup } from "~/components/rhythm/rowDrag";
import { groupKeyOf, groupPositions, reorderGroup } from "~/components/today/dayOrder";
import { addDaysToDateKey, parseDateOnly } from "~/utils/dateUtils";
import { useAppDate } from "~/i18n/useAppDate";
import { useRetryableSave } from "~/utils/useRetryableSave";
import { cn } from "~/lib/utils";
import { tagColorClasses } from "~/lib/tagPalette";
import { themesCoveringTime, type TimeThemeLike } from "~/lib/timeThemes";
import LookAheadRow from "./LookAheadRow";
import PlaceList from "./PlaceList";
import SessionToast from "./SessionToast";
import type { LookAheadBlock, LookAheadDay, LookAheadItem, LookAheadView } from "./types";

type Props = {
  sessionId: string;
  /** The day the session is continued, never the session's own date (AC-28, AC-40). */
  todayKey: string;
  /** The look-ahead is complete and stored: go on to When and where. */
  onDone: () => Promise<void> | void;
};

type Toast = { id: number; message: string; onUndo?: () => Promise<void> };

const BLOCKS: LookAheadBlock[] = ["fromBefore", "fromGap"];

function without<T>(rec: Record<string, T>, key: string): Record<string, T> {
  if (!(key in rec)) return rec;
  const next = { ...rec };
  delete next[key];
  return next;
}

/**
 * The look-ahead (build plan §5 SR7, spec §4.6, plate 7): the next session's
 * date as six chips, "From before" and "From the gap" under it, "No date yet",
 * and one column of days from today to the day before that date.
 *
 * It opens by gathering to the day before the shown next date, as Today does
 * on mount, then reads the view (SR5 *Owed*: the query only reads); if
 * gathering fails the view is read anyway and the days give way to one line
 * with Try again (W28, AC-70). The view is read fresh on every showing of the
 * step, and again after each write, so what is drawn is what is stored.
 * Nothing here is counted (§4.9), and a failed save is amber, on its row.
 */
export default function LookAheadStep({ sessionId, todayKey, onDone }: Props) {
  const { t } = useTranslation();
  const { fmt } = useAppDate();
  const { call } = useApi();

  const [view, setView] = useState<LookAheadView | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [gatherFailed, setGatherFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [themes, setThemes] = useState<Record<string, TimeThemeLike[]>>({});
  const [menuOpenId, setMenuOpenId] = useState<string | null>(null);
  const [noDateOpen, setNoDateOpen] = useState(false);
  const [rowFailed, setRowFailed] = useState<Record<string, () => void>>({});
  const [rowPending, setRowPending] = useState<Record<string, string>>({});
  const [orderFailed, setOrderFailed] = useState<Record<string, () => void>>({});
  const [blockFailed, setBlockFailed] = useState<Record<string, () => void>>({});
  const [gone, setGone] = useState<Partial<Record<LookAheadBlock, true>>>({});
  const [nextPending, setNextPending] = useState<string | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const [captureDay, setCaptureDay] = useState<string | null>(null);

  const nextSave = useRetryableSave<any>();
  const completeSave = useRetryableSave<any>();

  const alive = useRef(true);
  const viewRef = useRef<LookAheadView | null>(null);
  viewRef.current = view;
  const themesAsked = useRef(new Set<string>());
  const shownMarked = useRef(new Set<LookAheadBlock>());
  const toastId = useRef(0);

  const sensors = useRowDragSensors();
  const titleOf = useCallback(
    (id: string) => view?.days.flatMap((d) => d.items).find((i) => i.action.id === id)?.action.title ?? "",
    [view]
  );
  const dndAccessibility = useDndAccessibility(titleOf);

  const readView = useCallback(async (): Promise<LookAheadView | null> => {
    const res = await call({ query: GET_RHYTHM_LOOK_AHEAD, variables: { sessionId, todayKey } });
    return (res?.rhythmLookAhead as LookAheadView | undefined) ?? null;
  }, [call, sessionId, todayKey]);

  /** Read the stored view again. A failed read keeps what is on screen. */
  const reload = useCallback(async () => {
    const next = await readView();
    if (next && alive.current) setView(next);
  }, [readView]);

  /** Opening: read, gather to the day before the next date, read again (decisions 1 and 2). */
  const open = useCallback(async () => {
    setLoadFailed(false);
    setGatherFailed(false);
    const first = await readView();
    if (!alive.current) return;
    if (!first) {
      setLoadFailed(true);
      return;
    }
    const gathered = await call({
      query: RUN_ACTION_GATHERING,
      variables: { todayDate: todayKey, endDate: addDaysToDateKey(first.nextDateKey, -1) },
    });
    if (!alive.current) return;
    if (gathered === null) {
      // Read anyway: the head and the lists beside the days are still true.
      setGatherFailed(true);
      setView(first);
      return;
    }
    const second = await readView();
    if (alive.current) setView(second ?? first);
  }, [call, readView, todayKey]);

  useEffect(() => {
    alive.current = true;
    open();
    return () => {
      alive.current = false;
    };
    // The step is mounted fresh on each showing; that is the read (decision 2).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // "From before" and "From the gap" count as offered once shown (PD-14, AC-52): on render.
  useEffect(() => {
    if (!view) return;
    for (const block of BLOCKS) {
      if (view[block] !== null && !shownMarked.current.has(block)) {
        shownMarked.current.add(block);
        call({ query: MARK_SHOWN, variables: { sessionId, block } }).then((res) => {
          if (res === null) shownMarked.current.delete(block);
        });
      }
    }
  }, [view, call, sessionId]);

  // Time Theme bands, per shown day (D-14). A failed read draws no band.
  const dayKeys = useMemo(() => (view?.days ?? []).map((d) => d.dateKey), [view]);
  const dayKeysJoined = dayKeys.join(",");
  useEffect(() => {
    const missing = dayKeys.filter((k) => !themesAsked.current.has(k));
    if (missing.length === 0) return;
    missing.forEach((k) => themesAsked.current.add(k));
    Promise.all(
      missing.map((k) =>
        call({ query: GET_TIME_THEMES_FOR_DATE, variables: { dateKey: k } }).then(
          (res: any) => [k, (res?.timeThemesForDate ?? []) as TimeThemeLike[]] as const
        )
      )
    ).then((entries) => {
      if (alive.current) setThemes((prev) => ({ ...prev, ...Object.fromEntries(entries) }));
    });
    // dayKeys is derived from the joined string.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dayKeysJoined, call]);

  // A capture that landed on a shown day, or on no day, appears there at once (AC-73).
  useEffect(() => {
    const onCaptured = (e: Event) => {
      const dateKey = (e as CustomEvent<CapturedEventDetail>).detail?.dateKey ?? null;
      const shown = viewRef.current?.days.some((d) => d.dateKey === dateKey);
      if (dateKey === null || shown) reload();
    };
    window.addEventListener(CAPTURED_EVENT, onCaptured);
    return () => window.removeEventListener(CAPTURED_EVENT, onCaptured);
  }, [reload]);

  const showToast = (message: string, onUndo?: () => Promise<void>) => {
    toastId.current += 1;
    setToast({ id: toastId.current, message, onUndo });
  };

  const dayLabel = (dateKey: string) => fmt(parseDateOnly(dateKey), "weekdayShortDay");
  const dayHeading = (dateKey: string) => {
    const heading = fmt(parseDateOnly(dateKey), "weekdayDayMonth");
    return dateKey === todayKey ? t("rhythm.session.lookAheadStep.dayToday", { day: heading }) : heading;
  };

  const updateDay = (dateKey: string, fn: (items: LookAheadItem[]) => LookAheadItem[]) =>
    setView((v) => (v ? { ...v, days: v.days.map((d) => (d.dateKey === dateKey ? { ...d, items: fn(d.items) } : d)) } : v));

  // ── The next date (W22, AC-40, AC-41) ───────────────────────────────────
  const nextChoices = Array.from({ length: 6 }, (_, i) => addDaysToDateKey(todayKey, i + 2));
  const selectedNext = nextPending ?? view?.nextDateKey ?? null;

  const saveNext = async (dateKey: string) => {
    setBusy(true);
    const res = await nextSave.save(() =>
      call({ query: SET_NEXT_DATE, variables: { sessionId, todayKey, dateKey } })
    );
    if (res !== null) {
      // The server gathered for the days it newly shows; the days now come from its view.
      setGatherFailed(false);
      await reload();
      setNextPending(null);
    }
    setBusy(false);
  };
  const chooseNext = (dateKey: string) => {
    if (dateKey === selectedNext && !nextSave.failed) return;
    setNextPending(dateKey);
    saveNext(dateKey);
  };

  // ── Rows: a day, a time, removal ────────────────────────────────────────
  const planItem = (actionId: string, pendingKey: string | null, variables: { dateKey: string | null; startTimeOfDay?: string | null }) => {
    const run = async () => {
      if (pendingKey) setRowPending((p) => ({ ...p, [actionId]: pendingKey }));
      setRowFailed((p) => without(p, actionId));
      const res = await call({ query: PLAN_ITEM, variables: { sessionId, actionId, todayKey, ...variables } });
      if (res === null) {
        setRowFailed((p) => ({ ...p, [actionId]: run }));
        return;
      }
      setRowPending((p) => without(p, actionId));
      setMenuOpenId(null);
      await reload();
    };
    return run();
  };

  const removeItem = (item: LookAheadItem) => {
    const actionId = item.action.id;
    const run = async () => {
      setRowFailed((p) => without(p, actionId));
      const res = await call({ query: REMOVE_ITEM, variables: { sessionId, actionId, removed: true } });
      if (res === null) {
        setRowFailed((p) => ({ ...p, [actionId]: run }));
        return;
      }
      setMenuOpenId(null);
      setView((v) =>
        v ? { ...v, days: v.days.map((d) => ({ ...d, items: d.items.filter((i) => i.action.id !== actionId) })) } : v
      );
      showToast(t("rhythm.session.lookAheadStep.removedToast", { title: item.action.title }), async () => {
        const undone = await call({ query: REMOVE_ITEM, variables: { sessionId, actionId, removed: false } });
        if (undone === null) return; // the toast stays; Undo can be tapped again
        setToast(null);
        await reload();
      });
    };
    return run();
  };

  // ── Order: a drag, Move up, Move down (AC-74); a failed save puts it back (§2.3 #27) ──
  const applyOrder = async (dateKey: string, groupKey: string, newIds: string[], oldIds: string[]) => {
    setOrderFailed((p) => without(p, dateKey));
    updateDay(dateKey, (items) => reorderGroup(items, groupKey, newIds));
    const res = await call({ query: ORDER_DAY, variables: { dateKey, actionIds: newIds } });
    if (res === null) {
      updateDay(dateKey, (items) => reorderGroup(items, groupKey, oldIds));
      setOrderFailed((p) => ({ ...p, [dateKey]: () => applyOrder(dateKey, groupKey, newIds, oldIds) }));
    }
  };

  const visibleOf = (day: LookAheadDay) => day.items.filter((i) => !i.crossed);

  const moveRow = (day: LookAheadDay, actionId: string, direction: "up" | "down") => {
    const visible = visibleOf(day);
    const current = visible.find((i) => i.action.id === actionId);
    if (!current) return;
    const groupKey = groupKeyOf(current);
    const groupIds = visible.filter((i) => groupKeyOf(i) === groupKey).map((i) => i.action.id);
    const idx = groupIds.indexOf(actionId);
    const swapWith = direction === "up" ? idx - 1 : idx + 1;
    if (swapWith < 0 || swapWith >= groupIds.length) return;
    const reordered = [...groupIds];
    [reordered[idx], reordered[swapWith]] = [reordered[swapWith], reordered[idx]];
    setMenuOpenId(null);
    applyOrder(day.dateKey, groupKey, reordered, groupIds);
  };

  const onDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id || !view) return;
    const day = view.days.find((d) => d.items.some((i) => i.action.id === active.id));
    if (!day || !day.items.some((i) => i.action.id === over.id)) return; // across days: not a drop
    const visible = visibleOf(day);
    const from = visible.find((i) => i.action.id === active.id);
    const to = visible.find((i) => i.action.id === over.id);
    if (!from || !to) return;
    const groupKey = groupKeyOf(from);
    // A drop across start times is refused and slides back, with no message (W6, W27).
    if (groupKey !== groupKeyOf(to)) return;
    const groupIds = visible.filter((i) => groupKeyOf(i) === groupKey).map((i) => i.action.id);
    const reordered = arrayMove(groupIds, groupIds.indexOf(active.id as string), groupIds.indexOf(over.id as string));
    applyOrder(day.dateKey, groupKey, reordered, groupIds);
  };

  // ── "No date yet", "From before", "From the gap" ────────────────────────
  const placeOnDay = (actionId: string, dateKey: string) => planItem(actionId, dateKey, { dateKey });

  const letAllGo = (block: LookAheadBlock, ids: string[]) => {
    const run = async () => {
      setBlockFailed((p) => without(p, block));
      const res = await call({ query: LET_ALL_GO, variables: { sessionId, block, actionIds: ids, undo: false } });
      if (res === null) {
        setBlockFailed((p) => ({ ...p, [block]: run }));
        return;
      }
      setGone((g) => ({ ...g, [block]: true }));
      showToast(t("rhythm.session.lookAheadStep.letGoToast"), async () => {
        const undone = await call({ query: LET_ALL_GO, variables: { sessionId, block, actionIds: ids, undo: true } });
        if (undone === null) return;
        setGone((g) => {
          const next = { ...g };
          delete next[block];
          return next;
        });
        setToast(null);
        await reload();
      });
      await reload();
    };
    return run();
  };

  // ── Capture onto a day (W23) ────────────────────────────────────────────
  const captured = (info: CapturedInfo) => {
    setCaptureDay(null);
    showToast(info.toast);
    // The one announcement capture has (events.ts): this step's listener reads the view again.
    window.dispatchEvent(new CustomEvent<CapturedEventDetail>(CAPTURED_EVENT, { detail: { dateKey: info.dateKey } }));
  };

  // ── The foot ────────────────────────────────────────────────────────────
  const goOn = async () => {
    const res = await completeSave.save(() => call({ query: COMPLETE_LOOK_AHEAD, variables: { sessionId, todayKey } }));
    if (res === null) return;
    await onDone();
  };

  const retryLine = (testId: string, message: string, onRetry: () => void) => (
    <div className="space-y-3" data-testid={testId}>
      <p className="text-sm text-muted-foreground">{message}</p>
      <Button variant="outline" className="h-auto min-h-11" onClick={onRetry}>
        {t("rhythm.session.tryAgain")}
      </Button>
    </div>
  );

  if (loadFailed) return retryLine("look-ahead-error", t("rhythm.session.lookAheadStep.daysLoadError"), open);
  if (!view) {
    return (
      <div className="space-y-3" aria-busy="true">
        <Skeleton className="h-11 w-full" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }

  const renderBlock = (block: LookAheadBlock) => {
    const items = view[block];
    if (items === null) return null;
    const label = t(`rhythm.session.lookAheadStep.${block}`);
    if (gone[block]) {
      // W37: the block collapses to one dimmed line; Undo is in the notice.
      return (
        <p key={block} data-testid={`block-gone-${block}`} className="flex min-h-11 items-center gap-x-2 text-sm text-muted-foreground">
          <span>{label}</span>
          <span>{t("rhythm.session.lookAheadStep.letGone")}</span>
        </p>
      );
    }
    if (items.length === 0) return null;
    return (
      <section key={block} data-testid={`block-${block}`} className="space-y-2 rounded-md border bg-muted/40 p-3">
        <h2 className="text-base font-semibold">{label}</h2>
        <PlaceList
          items={items}
          dayKeys={dayKeys}
          dayLabel={dayLabel}
          placeLabel={t("rhythm.session.lookAheadStep.keepOn")}
          onPlace={placeOnDay}
          failed={rowFailed}
          pending={rowPending}
        />
        <button
          type="button"
          className="min-h-11 rounded-md border border-input bg-background px-3 text-sm font-medium hover:bg-muted"
          onClick={() =>
            letAllGo(
              block,
              items.map((a) => a.id)
            )
          }
        >
          {t("rhythm.session.lookAheadStep.letAllGo")}
        </button>
        {blockFailed[block] && <NotSavedLine className="py-1.5" onRetry={blockFailed[block]} />}
      </section>
    );
  };

  const renderRow = (day: LookAheadDay, item: LookAheadItem, pos: { idx: number; size: number }) => {
    const theme = themesCoveringTime(themes[day.dateKey] ?? [], item.action.startTimeOfDay)[0];
    return (
      <LookAheadRow
        key={`${item.action.id}:${item.action.startTimeOfDay ?? ""}`}
        item={item}
        dateKey={day.dateKey}
        otherDayKeys={dayKeys.filter((k) => k !== day.dateKey)}
        laterMinKey={view.nextDateKey}
        dayLabel={dayLabel}
        menuOpen={menuOpenId === item.action.id}
        onToggleMenu={() => setMenuOpenId((cur) => (cur === item.action.id ? null : item.action.id))}
        canMoveUp={pos.idx > 0}
        canMoveDown={pos.idx < pos.size - 1}
        onMove={(dir) => moveRow(day, item.action.id, dir)}
        onPlan={(dateKey) => planItem(item.action.id, dateKey ?? "none", { dateKey })}
        onSetTime={(time) => planItem(item.action.id, null, { dateKey: day.dateKey, startTimeOfDay: time })}
        onRemove={() => removeItem(item)}
        onDeleted={reload}
        band={theme ? tagColorClasses(theme.tags[0]?.color).band : null}
        pending={rowPending[item.action.id] ?? null}
        onRetry={rowFailed[item.action.id] ?? null}
      />
    );
  };

  const renderDay = (day: LookAheadDay) => {
    const visible = visibleOf(day);
    const timed = visible.filter((i) => i.action.startTimeOfDay);
    const anyTime = visible.filter((i) => !i.action.startTimeOfDay);
    const positions = groupPositions(visible);
    const dayThemes = themes[day.dateKey] ?? [];
    return (
      <section key={day.dateKey} data-testid="look-ahead-day" data-date={day.dateKey} className="space-y-2">
        <h2 className="text-base font-semibold">{dayHeading(day.dateKey)}</h2>
        {dayThemes.length > 0 && (
          <div data-testid="day-themes" className="flex flex-wrap items-center gap-2 text-xs">
            {dayThemes.map((theme) => (
              <span
                key={theme.id}
                className={cn("inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5", tagColorClasses(theme.tags[0]?.color).chip)}
              >
                <span className="min-w-0 break-words">{theme.title}</span>
                <bdi dir="ltr">
                  {theme.startTimeOfDay}–{theme.endTimeOfDay}
                </bdi>
              </span>
            ))}
          </div>
        )}
        {orderFailed[day.dateKey] && <NotSavedLine className="py-1.5" onRetry={orderFailed[day.dateKey]} />}
        {visible.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("rhythm.session.lookAheadStep.nothingPlanned")}</p>
        ) : (
          <SortableContext items={visible.map((i) => i.action.id)} strategy={verticalListSortingStrategy}>
            {timed.length > 0 && (
              <ul className="space-y-2">{timed.map((item) => renderRow(day, item, positions.get(item.action.id)!))}</ul>
            )}
            {anyTime.length > 0 && (
              <>
                {timed.length > 0 && (
                  <h3 className="text-sm font-medium text-muted-foreground">{t("rhythm.today.anyTime")}</h3>
                )}
                <ul className="space-y-2">{anyTime.map((item) => renderRow(day, item, positions.get(item.action.id)!))}</ul>
              </>
            )}
          </SortableContext>
        )}
        <button
          type="button"
          className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-primary hover:underline"
          onClick={() => setCaptureDay(day.dateKey)}
        >
          <Plus className="size-4" aria-hidden />
          {t("rhythm.session.lookAheadStep.addTo", { day: fmt(parseDateOnly(day.dateKey), "weekday") })}
        </button>
      </section>
    );
  };

  return (
    <div className="space-y-6" data-testid="look-ahead">
      <div className="space-y-2">
        <p className="text-sm font-medium">{t("rhythm.session.lookAheadStep.nextDate")}</p>
        <div role="group" aria-label={t("rhythm.session.lookAheadStep.nextDate")} className="flex flex-wrap gap-2">
          {nextChoices.map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={selectedNext === k}
              className={cn(
                "min-h-11 min-w-11 rounded-full border px-3 text-sm hover:bg-muted",
                selectedNext === k ? "border-primary bg-primary/10 font-medium" : "border-input"
              )}
              onClick={() => chooseNext(k)}
            >
              {dayLabel(k)}
            </button>
          ))}
        </div>
        {nextSave.failed && nextPending && (
          <NotSavedLine className="py-1.5" onRetry={() => saveNext(nextPending)} />
        )}
      </div>

      {BLOCKS.map(renderBlock)}

      {view.noDate.length > 0 && (
        <section data-testid="no-date-yet" className="space-y-2">
          <button
            type="button"
            aria-expanded={noDateOpen}
            className="flex min-h-11 items-center gap-1 text-base font-semibold"
            onClick={() => setNoDateOpen((o) => !o)}
          >
            {noDateOpen ? <ChevronDown className="size-4" aria-hidden /> : <ChevronRight className="size-4 rtl:rotate-180" aria-hidden />}
            {t("rhythm.session.noDateYet")}
          </button>
          {noDateOpen && (
            <PlaceList
              items={view.noDate}
              dayKeys={dayKeys}
              dayLabel={dayLabel}
              placeLabel={t("rhythm.session.lookAheadStep.placeOn")}
              onPlace={placeOnDay}
              failed={rowFailed}
              pending={rowPending}
            />
          )}
        </section>
      )}

      {gatherFailed ? (
        retryLine("look-ahead-days-error", t("rhythm.session.lookAheadStep.daysLoadError"), open)
      ) : (
        <DndContext
          sensors={sensors}
          modifiers={rowDragModifiers}
          collisionDetection={closestCenter}
          onDragStart={vibrateOnPickup}
          onDragEnd={onDragEnd}
          accessibility={dndAccessibility}
        >
          <div className="space-y-6">
            {view.days.map(renderDay)}
            {busy && <Skeleton className="h-12 w-full rounded-md" aria-hidden />}
          </div>
        </DndContext>
      )}

      <div className="space-y-1 border-t pt-4">
        <Button className="h-auto min-h-11" onClick={goOn} loading={completeSave.saving}>
          {t("rhythm.session.continue")}
        </Button>
        {completeSave.failed && <NotSavedLine className="py-1.5" onRetry={goOn} />}
      </div>

      {toast && <SessionToast key={toast.id} message={toast.message} onUndo={toast.onUndo} onExpire={() => setToast(null)} />}
      {captureDay && (
        <CaptureSheet fixedDateKey={captureDay} onClose={() => setCaptureDay(null)} onCaptured={captured} />
      )}
    </div>
  );
}
