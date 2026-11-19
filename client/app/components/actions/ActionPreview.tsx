import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { DateField } from "~/components/ui/date-field";
import { Label } from "~/components/ui/label";
import { ConfirmDialog } from "~/components/ui/confirm-dialog";
import { Pencil, Settings, Trash2, MoreVertical, Info, StickyNote, CalendarClock } from "lucide-react";
import type { Action } from "./ActionsListPage";
// `format` here only ever builds the Gregorian `min` attribute for a date
// input; everything a person reads goes through `fmt` from `useAppDate`.
import { isToday, isBefore, isAfter, format, isValid } from "date-fns";
import { parseDateOnly, toLocalDateString } from "~/utils/dateUtils";
import { useAppDate } from "~/i18n/useAppDate";
import { Badge } from "../ui/badge";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { useEffect, useState, useRef } from "react";
import { useApi } from "~/api/useApi";
import { useSubmitGuard } from "~/utils/useSubmitGuard";
import { useRetryableSave } from "~/utils/useRetryableSave";
import {
  DELETE_ACTION,
  SET_CROSSED,
  POSTPONE_ACTION,
} from "~/api/queries";
import NotesModal from "~/components/notes/NotesModal";
import CrossOutControl, { CrossedTitle } from "~/components/rhythm/CrossOutControl";
import NotSavedLine from "~/components/rhythm/NotSavedLine";

/** Action with optional today-module fields (project, goal, milestone, estimatedTimeMinutes, startTimeOfDay). */
export type ActionWithTodayFields = Action & {
  project?: { id: string; title: string } | null;
  goal?: { id: string; title: string } | null;
  milestone?: { id: string; title: string } | null;
  isGathered?: boolean;
  sourceType?: string | null;
  startTimeOfDay?: string | null;
  estimatedTimeMinutes?: number | null;
};

export type ActionPreviewReturnState =
  | { from: "project"; projectId: string }
  | { from: "goal"; goalId: string; milestoneId?: string };

interface ActionPreviewProps {
  action: Action | ActionWithTodayFields;
  onToggle?: (id: string, done: boolean) => void;
  /** SR1: a cross or uncross that saved — a parent keeping its own copy of the action (ProjectPreview) uses this to update it, since onRefetch doesn't re-read the server here. */
  onCrossedChange?: (id: string, crossedPending: boolean) => void;
  onReschedule?: () => void;
  onDelete?: (id: string) => void;
  onRefetch?: () => void;
  /** When opening action form (edit), pass this as location state so cancel/submit return here. */
  returnTo?: ActionPreviewReturnState;
}

export default function ActionPreview({
  onToggle,
  onCrossedChange,
  onReschedule,
  onDelete,
  action,
  onRefetch,
  returnTo,
}: ActionPreviewProps) {
  const { t } = useTranslation();
  const { fmt } = useAppDate();
  const navigate = useNavigate();
  // The square control's own state (SR1): crossed for today, not `done` —
  // `done` moves only through the look-back (§6 "The `done` invariant").
  const [crossed, setCrossed] = useState(Boolean((action as any).crossedPending));
  const [movedToast, setMovedToast] = useState(false);
  const movedToastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // The crossed value a failed save was trying to reach, so Try again repeats
  // the same intent rather than whatever `crossed` reverted to on screen.
  const pendingCrossedRef = useRef<boolean | null>(null);
  // A second tap while a save is in flight would send the opposite intent.
  const crossInFlight = useRef(false);
  const {
    save: saveCross,
    retry: retryCross,
    failed: crossSaveFailed,
    clear: clearCrossFailure,
  } = useRetryableSave<{
    setCrossed: { action: { crossedPending?: boolean | null }; moved: boolean };
  }>();
  const [notesOpen, setNotesOpen] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [postponeModalOpen, setPostponeModalOpen] = useState(false);
  const [postponeDate, setPostponeDate] = useState("");
  const [infoBalloonOpen, setInfoBalloonOpen] = useState(false);
  const [infoHover, setInfoHover] = useState(false);
  const infoRef = useRef<HTMLDivElement>(null);
  const { call } = useApi();
  const { submitting: postponing, run: runPostpone } = useSubmitGuard();
  const { submitting: deleting, run: runDelete } = useSubmitGuard();
  const minDate = format(new Date(), "yyyy-MM-dd");
  const showInfoBalloon = infoBalloonOpen || infoHover;
  // Several parents render this row without an onRefetch, so a postpone would
  // otherwise leave the old date on screen. Track the new one locally.
  const [tbdOverride, setTbdOverride] = useState<string | null>(null);
  const effectiveTbd = tbdOverride ?? action.tbd;

  // tbd is typed as Date on Action but arrives from the API as a string, and the
  // local override is a "yyyy-MM-dd" string — so accept both here.
  function getStatus(
    tbdValue: string | Date | null | undefined,
    done?: boolean | null
  ): string {
    if (done) return "Done";
    if (!tbdValue) return "Backlog";
    const tbd = parseDateOnly(tbdValue);
    if (!isValid(tbd)) return "Backlog";
    if (isToday(tbd)) return "In Progress";
    if (isBefore(tbd, new Date())) return "Ignored";
    if (isAfter(tbd, new Date())) return "TBD";
    return "";
  }

  function formatTbd(value: Action["tbd"] | any): string {
    if (value == null || value === "") return "No Date";
    const d = parseDateOnly(value);
    return isValid(d) ? fmt(d, "dayMonthYear") : "No Date";
  }

  useEffect(() => {
    setCrossed(Boolean((action as any).crossedPending));
  }, [action.id, (action as any).crossedPending]);

  // The timer belongs to this toast's own mount; a new one restarts it.
  useEffect(() => {
    return () => {
      if (movedToastTimer.current) clearTimeout(movedToastTimer.current);
    };
  }, []);

  // Drop the local date once the row is replaced or the parent refetches.
  useEffect(() => {
    setTbdOverride(null);
  }, [action.id, action.tbd]);

  useEffect(() => {
    if (!infoBalloonOpen) return;
    function handleClickOutside(e: MouseEvent) {
      if (infoRef.current && !infoRef.current.contains(e.target as Node)) {
        setInfoBalloonOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [infoBalloonOpen]);

  function getStatusColor(statusArg: string): string {
    switch (statusArg) {
      case "Done":
        return "bg-green-100 text-green-800";
      case "Backlog":
        return "bg-gray-100 text-gray-800";
      case "In Progress":
        return "bg-blue-100 text-blue-800";
      case "Ignored":
        return "bg-yellow-100 text-yellow-800";
      case "TBD":
        return "bg-purple-100 text-purple-800";
      default:
        return "";
    }
  }
  const status = getStatus(effectiveTbd, action.done);
  const statusColor = getStatusColor(status);
  const statusKey =
    status === "Done"
      ? "goalManage.statusDone"
      : status === "Backlog"
        ? "goalManage.statusBacklog"
        : status === "In Progress"
          ? "goalManage.statusInProgress"
          : status === "Ignored"
            ? "goalManage.statusIgnored"
            : status === "TBD"
              ? "goalManage.statusTbd"
              : "";
  const statusLabel = statusKey ? t(statusKey) : status;
  const tbdDisplay = formatTbd(effectiveTbd) === "No Date" ? t("actions.statusNoDate") : formatTbd(effectiveTbd);

  const handleManage = () => {
    navigate(`/activities/action/${action.id}`, { state: returnTo ?? undefined });
  };

  const applyCrossResult = (
    res: { setCrossed: { action: { crossedPending?: boolean | null }; moved: boolean } } | null,
    nextCrossed: boolean
  ) => {
    // A failed save leaves the control as the person set it, with "Not saved."
    // under it (SR1's trap) — never snaps it back, which would read as the
    // tap not having registered.
    if (!res?.setCrossed) return;
    clearCrossFailure();
    pendingCrossedRef.current = null;
    const nowPending = Boolean(res.setCrossed.action.crossedPending);
    setCrossed(nowPending);
    onCrossedChange?.(action.id ?? "", nowPending);
    if (nextCrossed && res.setCrossed.moved) {
      if (movedToastTimer.current) clearTimeout(movedToastTimer.current);
      setMovedToast(true);
      movedToastTimer.current = setTimeout(() => setMovedToast(false), 4000);
    }
    onRefetch?.();
  };

  // toggleAction is gone (SR1): the square control crosses the action out for
  // today, never touching `done`. A null result (useApi's D-5) shows
  // NotSavedLine and keeps the state the person chose rather than throwing.
  const handleToggle = async () => {
    if (crossInFlight.current) return;
    crossInFlight.current = true;
    try {
      const nextCrossed = !crossed;
      pendingCrossedRef.current = nextCrossed;
      setCrossed(nextCrossed);
      const todayKey = toLocalDateString(new Date());
      const res = await saveCross(() =>
        call({ query: SET_CROSSED, variables: { id: action.id, todayKey, crossed: nextCrossed } })
      );
      applyCrossResult(res, nextCrossed);
    } finally {
      crossInFlight.current = false;
    }
  };

  const handleCrossRetry = async () => {
    const nextCrossed = pendingCrossedRef.current;
    if (nextCrossed == null || crossInFlight.current) return;
    crossInFlight.current = true;
    try {
      setCrossed(nextCrossed);
      const res = await retryCross();
      applyCrossResult(res, nextCrossed);
    } finally {
      crossInFlight.current = false;
    }
  };

  const handlePostpone = async () => {
    if (!postponeDate) return;
    await runPostpone(async () => {
      try {
        const nextDate = postponeDate;
        await call({
          query: POSTPONE_ACTION,
          variables: { id: action.id, newDate: nextDate },
        });
        setTbdOverride(nextDate);
        setPostponeDate("");
        setPostponeModalOpen(false);
        onRefetch?.();
        onReschedule?.();
      } catch (e) {
        console.error(e);
      }
    });
  };

  const handleDelete = async () => {
    await runDelete(async () => {
      try {
        await call({
          query: DELETE_ACTION,
          variables: { id: action.id },
        });
        onDelete?.(action.id ?? '');
      } catch (err) {
        console.error("Delete failed", err);
      }
    });
  };
  

  // Shared by both variants: the today row's "Postpone" menu item and the list
  // row's quick reschedule button on ignored actions.
  const postponeModal = postponeModalOpen && (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true"
      onClick={() => setPostponeModalOpen(false)}
    >
      <div
        className="rounded-lg border bg-card p-4 shadow-lg w-full max-w-sm"
        onClick={(e) => e.stopPropagation()}
      >
        <Label htmlFor="action-preview-postpone-date" className="font-medium mb-3 flex items-center gap-2">
          {t("wizard.postponeToDate")} <Pencil className="h-3.5 w-3.5 text-muted-foreground shrink-0" aria-hidden />
        </Label>
        <div className="flex gap-2">
          <DateField
            id="action-preview-postpone-date"
            min={minDate}
            value={postponeDate}
            onChange={(e) => setPostponeDate(e.target.value)}
            className="flex-1"
          />
          <Button
            size="sm"
            onClick={handlePostpone}
            disabled={!postponeDate}
            loading={postponing}
          >
            {t("wizard.setDate")}
          </Button>
        </div>
        <Button
          variant="ghost"
          size="sm"
          className="mt-2"
          onClick={() => setPostponeModalOpen(false)}
          disabled={postponing}
        >
          {t("common.cancel")}
        </Button>
      </div>
    </div>
  );

  // PD-19: the control is never shown on a fated or "just to know" row — the
  // server refuses both anyway, but the row shouldn't offer what it refuses.
  const canCross = action.actionFate == null && (action as any).reviewSetting !== "justToKnow";

  const otherAction = action as ActionWithTodayFields;
  const parentLabelOther =
    otherAction.milestone?.title
      ? t("actions.milestoneBadge", { title: otherAction.milestone.title })
      : otherAction.goal?.title
        ? t("actions.goalBadge", { title: otherAction.goal.title })
        : otherAction.project?.title
          ? t("actions.projectBadge", { title: otherAction.project.title })
          : null;

  return (
    <>
    <div
      key={action.id}
      className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-md border px-4 py-2 shadow-sm relative"
    >
      <div className="flex items-center gap-3 min-w-0 flex-1 basis-24">
        {canCross && <CrossOutControl crossed={crossed} onToggle={handleToggle} title={action.title} />}
        <div ref={infoRef} className="min-w-0 flex-1 flex items-center gap-1.5">
          <button
            type="button"
            className="shrink-0 rounded p-0.5 text-muted-foreground hover:text-foreground hover:bg-muted focus:outline-none focus:ring-2 focus:ring-ring"
            onClick={() => setInfoBalloonOpen((o) => !o)}
            onMouseEnter={() => setInfoHover(true)}
            onMouseLeave={() => setInfoHover(false)}
            aria-label={t("actions.actionDetails")}
          >
            <Info className="h-3.5 w-3.5" />
          </button>
          {(infoBalloonOpen || infoHover) && (
            <div
              className="absolute left-10 top-12 z-50 min-w-[180px] max-w-[320px] rounded-md border bg-popover px-3 py-2 text-sm shadow-md"
              role="tooltip"
            >
              <div className="space-y-1.5">
                <div className="font-medium break-words">{action.title}</div>
                {otherAction.estimatedTimeMinutes != null && otherAction.estimatedTimeMinutes > 0 && (
                  <div>{t("actions.estimatedMin", { min: otherAction.estimatedTimeMinutes })}</div>
                )}
                {otherAction.startTimeOfDay && (
                  <div>{t("today.timeToDo")}: {otherAction.startTimeOfDay}</div>
                )}
                {parentLabelOther && (
                  <div className="text-muted-foreground">{parentLabelOther}</div>
                )}
                {!otherAction.estimatedTimeMinutes && !otherAction.startTimeOfDay && !parentLabelOther && (
                  <div className="text-muted-foreground">{t("actions.noOtherDetails")}</div>
                )}
              </div>
            </div>
          )}
          <div className="min-w-0">
            <div className="font-medium text-sm line-clamp-1">
              <CrossedTitle crossed={crossed}>{action.title}</CrossedTitle>
            </div>
            <div className="text-xs text-muted-foreground flex items-center gap-2 flex-wrap">
              {tbdDisplay}
              <Badge className={statusColor}>{statusLabel}</Badge>
              {/* An ignored action is one whose date has passed — the only thing
                  you usually want here is to give it a new one. */}
              {status === "Ignored" && (
                <Button
                  variant="outline"
                  size="sm"
                  className="h-6 gap-1 px-2 text-xs"
                  onClick={() => setPostponeModalOpen(true)}
                  disabled={postponing}
                >
                  <CalendarClock className="h-3.5 w-3.5" />
                  {t("actions.updateDate")}
                </Button>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-1 shrink-0">
        <Button variant="ghost" size="icon" onClick={() => setNotesOpen(true)}>
          <StickyNote className="h-4 w-4" />
          <span className="sr-only">{t("notes.openNotes")}</span>
        </Button>
        <Button variant="ghost" size="icon" onClick={handleManage}>
          <Settings className="h-4 w-4" />
          <span className="sr-only">{t("goalManage.manage")}</span>
        </Button>
        <Button variant="ghost" size="icon" onClick={() => setDeleteConfirmOpen(true)}>
          <Trash2 className="h-4 w-4" />
          <span className="sr-only">{t("common.delete")}</span>
        </Button>
      </div>
    </div>
    {crossSaveFailed && <NotSavedLine onRetry={handleCrossRetry} />}
    {movedToast && <p role="status" className="text-xs text-muted-foreground">{t("rhythm.crossOut.movedToast")}</p>}
    {postponeModal}
    {notesOpen && (
      <NotesModal
        entityType="action"
        entityId={action.id ?? ""}
        entityTitle={action.title}
        onClose={() => setNotesOpen(false)}
      />
    )}
    <ConfirmDialog
      open={deleteConfirmOpen}
      onOpenChange={(open) => !open && setDeleteConfirmOpen(false)}
      title={t("actions.deleteActionTitle")}
      description={t("actions.cannotUndo")}
      confirmLabel={t("actions.delete")}
      variant="destructive"
      onConfirm={handleDelete}
      confirmLoading={deleting}
    />
    </>
  );
}
