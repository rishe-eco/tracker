import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { DndContext, closestCenter, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { ChevronDown, ChevronRight, GraduationCap } from "lucide-react";
import { Skeleton } from "~/components/ui/skeleton";
import { Button } from "~/components/ui/button";
import { useApi } from "~/api/useApi";
import {
  GET_DAY_LIST,
  GET_RHYTHM_STATUS,
  ORDER_DAY,
  SET_CROSSED,
  RUN_ACTION_GATHERING,
  GET_SKILL_DUE_REVIEWS,
  GET_DUE_SKILL_PROBES,
  GET_TIME_THEMES_FOR_DATE,
} from "~/api/queries";
import { toLocalDateString, addDaysToDateKey } from "~/utils/dateUtils";
import { useAppDate } from "~/i18n/useAppDate";
import ModuleIntroOverlay from "~/components/onboarding/ModuleIntroOverlay";
import JournalQuickAdd from "~/components/journals/JournalQuickAdd";
import { CAPTURED_EVENT, type CapturedEventDetail } from "~/components/capture/events";
import CrossOutControl from "~/components/rhythm/CrossOutControl";
import { useDndAccessibility } from "~/components/rhythm/useDndAccessibility";
import NotSavedLine from "~/components/rhythm/NotSavedLine";
import ActionRowActions from "~/components/rhythm/ActionRowActions";
import { rowDragModifiers, useRowDragSensors, vibrateOnPickup } from "~/components/rhythm/rowDrag";
import SessionLine, { type RhythmStatus } from "./SessionLine";
import TodayRow, { type TodayRowItem } from "./TodayRow";
import { groupKeyOf, groupPositions, reorderGroup } from "./dayOrder";
import { type TimeThemeLike } from "~/lib/timeThemes";
import { tagColorClasses } from "~/lib/tagPalette";
import { cn } from "~/lib/utils";

export default function TodayPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { fmt } = useAppDate();
  const todayKey = toLocalDateString(new Date());
  const todaySteps = [
    { title: t("onboarding.modules.today.step1Title"), body: t("onboarding.modules.today.step1Body") },
    { title: t("onboarding.modules.today.step2Title"), body: t("onboarding.modules.today.step2Body") },
    { title: t("onboarding.modules.today.step3Title"), body: t("onboarding.modules.today.step3Body") },
  ];
  const { call } = useApi();

  const [items, setItems] = useState<TodayRowItem[] | null>(null);
  const [status, setStatus] = useState<RhythmStatus | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [foldOpen, setFoldOpen] = useState(false);
  const [skillsDueCount, setSkillsDueCount] = useState(0);
  const [themesToday, setThemesToday] = useState<TimeThemeLike[]>([]);
  const [failedCrossIds, setFailedCrossIds] = useState<Set<string>>(new Set());
  const [gatherRunning, setGatherRunning] = useState(false);
  const [orderFailed, setOrderFailed] = useState<{ groupKey: string; newOrderIds: string[]; oldOrderIds: string[] } | null>(null);
  const pendingCrossRef = useRef<Map<string, boolean>>(new Map());

  const sensors = useRowDragSensors();
  const titleOf = useCallback((id: string) => items?.find((i) => i.action.id === id)?.action.title ?? "", [items]);
  const dndAccessibility = useDndAccessibility(titleOf);

  // The one load Today's screen depends on (W28: a failed load hides the
  // session line too, since it comes from the same round trip).
  const loadToday = useCallback(async (): Promise<RhythmStatus | null> => {
    const [dayListRes, statusRes] = await Promise.all([
      call({ query: GET_DAY_LIST, variables: { dateKey: todayKey } }),
      call({ query: GET_RHYTHM_STATUS, variables: { todayKey } }),
    ]);
    if (!dayListRes || !statusRes) {
      setLoadError(true);
      return null;
    }
    setLoadError(false);
    setItems(dayListRes.dayList ?? []);
    setStatus(statusRes.rhythmStatus ?? null);
    return (statusRes.rhythmStatus as RhythmStatus) ?? null;
  }, [call, todayKey]);

  // A date, time or delete from a row's More menu: read the list again, so a
  // row moved to another day leaves and a new time sorts into its group.
  const reloadList = useCallback(() => {
    call({ query: GET_DAY_LIST, variables: { dateKey: todayKey } }).then((res: any) => {
      if (res) setItems(res.dayList ?? []);
    });
  }, [call, todayKey]);

  // Load, then gathering in the background (W7): the list shows what it has
  // at once, and gathered rows slot in without a message. Try again runs the
  // same path, so a first load that failed still gathers (verify SR2).
  const loadAndGather = useCallback(
    (isCancelled: () => boolean) => {
      loadToday().then((rhythm) => {
        if (isCancelled() || !rhythm) return;
        // AC-48: today to the day before the next session, capped at today+7.
        const endDate = rhythm.nextDueKey ? addDaysToDateKey(rhythm.nextDueKey, -1) : undefined;
        setGatherRunning(true);
        call({ query: RUN_ACTION_GATHERING, variables: { todayDate: todayKey, endDate } })
          .then(() => call({ query: GET_DAY_LIST, variables: { dateKey: todayKey } }))
          .then((res: any) => {
            if (!isCancelled() && res) setItems(res.dayList ?? []);
          })
          .catch(() => {})
          .finally(() => {
            if (!isCancelled()) setGatherRunning(false);
          });
      });
    },
    [loadToday, call, todayKey]
  );

  useEffect(() => {
    let cancelled = false;
    loadAndGather(() => cancelled);
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [todayKey]);

  // A capture that landed on today appears in its place at once (J2.7): the top
  // bar announces it, and Today re-reads its own list.
  useEffect(() => {
    const onCaptured = (e: Event) => {
      if ((e as CustomEvent<CapturedEventDetail>).detail?.dateKey !== todayKey) return;
      call({ query: GET_DAY_LIST, variables: { dateKey: todayKey } }).then((res: any) => {
        if (res) setItems(res.dayList ?? []);
      });
    };
    window.addEventListener(CAPTURED_EVENT, onCaptured);
    return () => window.removeEventListener(CAPTURED_EVENT, onCaptured);
  }, [call, todayKey]);

  // The one line the Skills Engine is allowed on Today (00-skills-engine.md
  // §12), now without its number (PD-9, AC-61): due reviews and a due probe
  // collapse into a single quiet line.
  useEffect(() => {
    let cancelled = false;
    Promise.all([call({ query: GET_SKILL_DUE_REVIEWS }), call({ query: GET_DUE_SKILL_PROBES })]).then(
      ([reviews, probes]) => {
        if (cancelled) return;
        const count = (reviews?.skillDueReviews?.length ?? 0) + (probes?.dueSkillProbes?.length ?? 0);
        setSkillsDueCount(count);
      }
    );
    return () => {
      cancelled = true;
    };
  }, [call]);

  // Time Themes: today's active bands, a soft banner (time-themes.md §2).
  useEffect(() => {
    call({ query: GET_TIME_THEMES_FOR_DATE, variables: { dateKey: todayKey } }).then((res: any) =>
      setThemesToday(res?.timeThemesForDate ?? [])
    );
  }, [call, todayKey]);

  // A row whose save failed stays where the person left it, but on the open
  // list: "Not saved." in a closed fold would never be seen.
  const visibleItems = useMemo(
    () => (items ?? []).filter((i) => !i.crossed || failedCrossIds.has(i.action.id)),
    [items, failedCrossIds]
  );
  const crossedItems = useMemo(
    () => (items ?? []).filter((i) => i.crossed && !failedCrossIds.has(i.action.id)),
    [items, failedCrossIds]
  );
  const timedVisible = useMemo(() => visibleItems.filter((i) => i.action.startTimeOfDay), [visibleItems]);
  const anyTimeVisible = useMemo(() => visibleItems.filter((i) => !i.action.startTimeOfDay), [visibleItems]);
  const timedPositions = useMemo(() => groupPositions(timedVisible), [timedVisible]);

  const setItemCrossed = useCallback((actionId: string, crossed: boolean) => {
    setItems((prev) => prev?.map((i) => (i.action.id === actionId ? { ...i, crossed } : i)) ?? prev);
  }, []);

  // SR1's setCrossed, reused: never touches `done` (§6 "The `done`
  // invariant"). A null result (useApi's D-5) shows NotSavedLine and keeps the
  // row as the person set it (SR1's trap), never reverting it.
  const performCross = useCallback(
    async (actionId: string, nextCrossed: boolean) => {
      pendingCrossRef.current.set(actionId, nextCrossed);
      setItemCrossed(actionId, nextCrossed);
      const res = await call({
        query: SET_CROSSED,
        variables: { id: actionId, todayKey, crossed: nextCrossed },
      });
      if (!res?.setCrossed) {
        setFailedCrossIds((prev) => new Set(prev).add(actionId));
        return;
      }
      setFailedCrossIds((prev) => {
        if (!prev.has(actionId)) return prev;
        const next = new Set(prev);
        next.delete(actionId);
        return next;
      });
      pendingCrossRef.current.delete(actionId);
      setItemCrossed(actionId, Boolean(res.setCrossed.action?.crossedPending));
    },
    [call, todayKey, setItemCrossed]
  );

  const handleCrossToggle = useCallback(
    (item: TodayRowItem) => performCross(item.action.id, !item.crossed),
    [performCross]
  );
  const handleCrossRetry = useCallback(
    (actionId: string) => {
      const next = pendingCrossRef.current.get(actionId);
      if (next == null) return;
      performCross(actionId, next);
    },
    [performCross]
  );

  // AC-11, AC-74: one group only — one start time, or "Any time". orderDay
  // refuses a mixed group; a refused drop just isn't attempted (W27).
  // A failed save puts the order back and says so (spec §2.3 #27, W29); the
  // line's Try again repeats the same order. Reverts by group, with functional
  // updates, so a change made meanwhile isn't overwritten.
  const applyOrder = useCallback(
    async (groupKey: string, newOrderIds: string[], oldOrderIds: string[]) => {
      setOrderFailed(null);
      setItems((prev) => (prev ? reorderGroup(prev, groupKey, newOrderIds) : prev));
      const res = await call({ query: ORDER_DAY, variables: { dateKey: todayKey, actionIds: newOrderIds } });
      if (res === null) {
        setItems((prev) => (prev ? reorderGroup(prev, groupKey, oldOrderIds) : prev));
        setOrderFailed({ groupKey, newOrderIds, oldOrderIds });
      }
    },
    [call, todayKey]
  );

  const handleMove = useCallback(
    (actionId: string, direction: "up" | "down") => {
      const current = visibleItems.find((i) => i.action.id === actionId);
      if (!current) return;
      const groupKey = groupKeyOf(current);
      const groupIds = visibleItems.filter((i) => groupKeyOf(i) === groupKey).map((i) => i.action.id);
      const idx = groupIds.indexOf(actionId);
      const swapWith = direction === "up" ? idx - 1 : idx + 1;
      if (swapWith < 0 || swapWith >= groupIds.length) return;
      const reordered = [...groupIds];
      [reordered[idx], reordered[swapWith]] = [reordered[swapWith], reordered[idx]];
      applyOrder(groupKey, reordered, groupIds);
    },
    [visibleItems, applyOrder]
  );

  const handleDragEnd = useCallback(
    (event: DragEndEvent) => {
      const { active, over } = event;
      if (!over || active.id === over.id) return;
      const fromIndex = visibleItems.findIndex((i) => i.action.id === active.id);
      const toIndex = visibleItems.findIndex((i) => i.action.id === over.id);
      if (fromIndex === -1 || toIndex === -1) return;
      const fromGroup = groupKeyOf(visibleItems[fromIndex]);
      const toGroup = groupKeyOf(visibleItems[toIndex]);
      // A drop across start times is refused and slides back silently (W6, W27):
      // the array is simply never reordered, so the dragged row returns to place.
      if (fromGroup !== toGroup) return;
      const groupIds = visibleItems.filter((i) => groupKeyOf(i) === fromGroup).map((i) => i.action.id);
      const reordered = arrayMove(
        groupIds,
        groupIds.indexOf(active.id as string),
        groupIds.indexOf(over.id as string)
      );
      applyOrder(fromGroup, reordered, groupIds);
    },
    [visibleItems, applyOrder]
  );

  const retry = () => {
    loadAndGather(() => false);
  };

  return (
    <>
      <ModuleIntroOverlay moduleKey="today" steps={todaySteps} />
      <main className="space-y-6 p-6">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold tracking-tight">{t("today.title")}</h1>
          <p className="text-sm text-muted-foreground">{fmt(new Date(), "weekdayDayMonth")}</p>
          {!loadError && status && <SessionLine status={status} />}
        </div>

        {themesToday.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 rounded-md border bg-muted/30 px-3 py-2 text-sm">
            <span className="font-medium text-muted-foreground">{t("wizard.themesToday")}</span>
            {themesToday.map((theme) => {
              const classes = tagColorClasses(theme.tags[0]?.color);
              return (
                <span
                  key={theme.id}
                  className={cn("inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs", classes.chip)}
                >
                  <span className={cn("h-1.5 w-1.5 rounded-full", classes.dot)} aria-hidden />
                  {theme.title} (<bdi dir="ltr">{theme.startTimeOfDay}–{theme.endTimeOfDay}</bdi>)
                </span>
              );
            })}
          </div>
        )}

        {skillsDueCount > 0 && (
          <button
            onClick={() => navigate("/tools")}
            className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
          >
            <GraduationCap className="h-4 w-4 shrink-0" aria-hidden />
            {t("today.skillsDuePlain")}
          </button>
        )}

        {loadError ? (
          <div className="flex items-center gap-3 rounded-md border px-4 py-3 text-sm">
            <span>{t("rhythm.today.loadError")}</span>
            <Button size="sm" variant="outline" onClick={retry}>
              {t("rhythm.today.tryAgain")}
            </Button>
          </div>
        ) : items === null ? (
          <div className="space-y-2">
            <Skeleton className="h-14 w-full rounded-md" />
            <Skeleton className="h-14 w-full rounded-md" />
          </div>
        ) : items.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("rhythm.today.empty")}</p>
        ) : (
          <>
          {orderFailed && (
            <NotSavedLine
              className="mb-2"
              onRetry={() => applyOrder(orderFailed.groupKey, orderFailed.newOrderIds, orderFailed.oldOrderIds)}
            />
          )}
          <DndContext
            sensors={sensors}
            modifiers={rowDragModifiers}
            collisionDetection={closestCenter}
            onDragStart={vibrateOnPickup}
            onDragEnd={handleDragEnd}
            accessibility={dndAccessibility}
          >
            <SortableContext
              items={visibleItems.map((i) => i.action.id)}
              strategy={verticalListSortingStrategy}
            >
              {timedVisible.length > 0 && (
                <ul className="space-y-2">
                  {timedVisible.map((item) => {
                    const pos = timedPositions.get(item.action.id)!;
                    return (
                      <TodayRow
                        key={item.action.id}
                        item={item}
                        canMoveUp={pos.idx > 0}
                        canMoveDown={pos.idx < pos.size - 1}
                        dateKey={todayKey}
                        onChanged={reloadList}
                        onMove={(dir) => handleMove(item.action.id, dir)}
                        onCrossToggle={() => handleCrossToggle(item)}
                        crossSaveFailed={failedCrossIds.has(item.action.id)}
                        onCrossRetry={() => handleCrossRetry(item.action.id)}
                      />
                    );
                  })}
                </ul>
              )}

              {anyTimeVisible.length > 0 && (
                <>
                  <h2 className="mt-4 text-sm font-medium text-muted-foreground">{t("rhythm.today.anyTime")}</h2>
                  <ul className="mt-2 space-y-2">
                    {anyTimeVisible.map((item, idx) => (
                      <TodayRow
                        key={item.action.id}
                        item={item}
                        canMoveUp={idx > 0}
                        canMoveDown={idx < anyTimeVisible.length - 1}
                        dateKey={todayKey}
                        onChanged={reloadList}
                        onMove={(dir) => handleMove(item.action.id, dir)}
                        onCrossToggle={() => handleCrossToggle(item)}
                        crossSaveFailed={failedCrossIds.has(item.action.id)}
                        onCrossRetry={() => handleCrossRetry(item.action.id)}
                      />
                    ))}
                  </ul>
                </>
              )}
            </SortableContext>
            {gatherRunning && (
              <div className="mt-2 space-y-2" aria-hidden>
                <Skeleton className="h-12 w-full rounded-md" />
              </div>
            )}
          </DndContext>
          </>
        )}

        {!loadError && crossedItems.length > 0 && (
          <div>
            <button
              type="button"
              aria-expanded={foldOpen}
              onClick={() => setFoldOpen((o) => !o)}
              className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
            >
              {foldOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
              {t("rhythm.today.crossedOutFold")}
            </button>
            {foldOpen && (
              <ul className="mt-2 space-y-2">
                {crossedItems.map((item) => (
                  <li
                    key={item.action.id}
                    className="flex items-center gap-3 rounded-md border bg-card py-1 ps-3 pe-1 opacity-70"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium">
                        <CrossOutControl
                          crossed
                          onToggle={() => handleCrossToggle(item)}
                          title={item.action.title}
                          className="truncate"
                        />
                      </div>
                      {item.action.startTimeOfDay && (
                        <div className="text-xs text-muted-foreground">
                          <bdi dir="ltr">{item.action.startTimeOfDay}</bdi>
                        </div>
                      )}
                      {failedCrossIds.has(item.action.id) && (
                        <NotSavedLine onRetry={() => handleCrossRetry(item.action.id)} />
                      )}
                    </div>
                    <ActionRowActions
                      action={item.action}
                      dateKey={todayKey}
                      returnState={{ from: "today" }}
                      onChanged={reloadList}
                      onDeleted={reloadList}
                    />
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        <JournalQuickAdd />
      </main>
    </>
  );
}
