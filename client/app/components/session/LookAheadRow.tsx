import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical, MoreHorizontal } from "lucide-react";
import { DateField } from "~/components/ui/date-field";
import { Input } from "~/components/ui/input";
import NotSavedLine from "~/components/rhythm/NotSavedLine";
import { useAppDate } from "~/i18n/useAppDate";
import { cn } from "~/lib/utils";
import type { LookAheadItem } from "./types";

type Props = {
  item: LookAheadItem;
  /** The day this row sits on. */
  dateKey: string;
  /** The other shown days, to move to (W24). */
  otherDayKeys: string[];
  /** A "Later…" date is a day after the shown ones: the next session's day or past it. */
  laterMinKey: string;
  dayLabel: (dateKey: string) => string;
  menuOpen: boolean;
  onToggleMenu: () => void;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onMove: (direction: "up" | "down") => void;
  /** A day, or null for "No date yet". */
  onPlan: (dateKey: string | null) => void;
  /** An "HH:mm", or null to clear the time. */
  onSetTime: (time: string | null) => void;
  onRemove: () => void;
  /** Tailwind classes of the Time Theme band this row's start time falls in (D-14), if any. */
  band: string | null;
  /** What was last chosen for the row's day while its save is out or has failed: a day key or "none". */
  pending: string | null;
  /** The row's save failed: its own line, with this as Try again (W29). */
  onRetry: (() => void) | null;
};

/**
 * One look-ahead row (build plan §5 SR7, W23, W24, W27): Today's row without
 * its cross-out control, a drag handle, and a "⋯" that opens Move to, Order,
 * Time and Remove under the row. The panel is part of the row's flow, not a
 * floating menu, so it can't run off a narrow screen. A row keeps where it is
 * until its save lands, and a failed save says so under it.
 */
export default function LookAheadRow({
  item,
  dateKey,
  otherDayKeys,
  laterMinKey,
  dayLabel,
  menuOpen,
  onToggleMenu,
  canMoveUp,
  canMoveDown,
  onMove,
  onPlan,
  onSetTime,
  onRemove,
  band,
  pending,
  onRetry,
}: Props) {
  const { t } = useTranslation();
  const { action, overlaps } = item;
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: action.id });
  const [laterOpen, setLaterOpen] = useState(false);
  const { calendar } = useAppDate();
  // "Later…" keeps a draft in Gregorian mode: the native date input fires a
  // change on every ArrowUp or typed digit, and each would move the row. It
  // commits on Enter or on leaving the field (SR9 item 9). The Jalali field
  // changes once, on a click or a committed entry, so that commits at once.
  const [laterDraft, setLaterDraft] = useState<string | null>(null);
  const [time, setTime] = useState(action.startTimeOfDay ?? "");

  const sourceLabel = action.project?.title
    ? action.project.title
    : action.isGathered && action.sourceType === "routine"
      ? t("rhythm.today.sourceRoutine")
      : action.isGathered && action.sourceType === "interval"
        ? t("rhythm.today.sourceInterval")
        : null;

  const commitLater = (key: string | null) => {
    setLaterDraft(null);
    // No day inside the shown ones, no half-typed day, nothing already saved: nothing is sent.
    if (key && /^\d{4}-\d{2}-\d{2}$/.test(key) && key >= laterMinKey && key !== pending) onPlan(key);
  };

  const commitTime = () => {
    if (time === (action.startTimeOfDay ?? "")) return;
    onSetTime(time === "" ? null : time);
  };

  const chip = (selected: boolean) =>
    cn(
      "inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border px-3 text-sm hover:bg-muted",
      selected ? "border-primary bg-primary/10 font-medium" : "border-input"
    );
  const step = "min-h-11 rounded-md border border-input px-3 text-sm hover:bg-muted";

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      data-testid="look-ahead-row"
      className={cn("relative rounded-md border bg-card", band, isDragging && "z-10 opacity-50")}
    >
      {overlaps && (
        <span
          role="img"
          aria-label={t("rhythm.today.overlapsLabel")}
          data-testid="overlap-mark"
          className="absolute inset-y-1 start-0 w-1 rounded-s bg-amber-500"
        />
      )}
      <div className="flex items-center gap-1 px-1 py-1">
        <button
          type="button"
          {...attributes}
          {...listeners}
          aria-label={t("rhythm.today.orderHandle", { title: action.title })}
          className="inline-flex min-h-11 min-w-11 shrink-0 touch-none cursor-grab items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground active:cursor-grabbing"
        >
          <GripVertical className="size-4" aria-hidden />
        </button>
        <div className="min-w-0 flex-1">
          <div className="break-words text-sm font-medium">{action.title}</div>
          {(action.startTimeOfDay || sourceLabel) && (
            <div className="flex min-w-0 flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
              {action.startTimeOfDay && <bdi dir="ltr">{action.startTimeOfDay}</bdi>}
              {sourceLabel && <span className="min-w-0 break-words">{sourceLabel}</span>}
            </div>
          )}
        </div>
        <button
          type="button"
          aria-label={t("rhythm.session.lookAheadStep.rowMenu", { title: action.title })}
          aria-expanded={menuOpen}
          className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
          onClick={onToggleMenu}
        >
          <MoreHorizontal className="size-4" aria-hidden />
        </button>
      </div>
      {onRetry && <NotSavedLine className="px-3 pb-1.5" onRetry={onRetry} />}

      {menuOpen && (
        <div data-testid="look-ahead-row-panel" className="space-y-3 border-t px-3 py-3">
          <div className="space-y-1">
            <p className="text-xs font-medium text-muted-foreground">{t("rhythm.session.lookAheadStep.moveTo")}</p>
            <div className="flex flex-wrap gap-2">
              {otherDayKeys.map((k) => (
                <button key={k} type="button" aria-pressed={pending === k} className={chip(pending === k)} onClick={() => onPlan(k)}>
                  {dayLabel(k)}
                </button>
              ))}
              <button type="button" aria-pressed={laterOpen} className={chip(laterOpen)} onClick={() => setLaterOpen((o) => !o)}>
                {t("rhythm.session.lookAheadStep.later")}
              </button>
              <button type="button" aria-pressed={pending === "none"} className={chip(pending === "none")} onClick={() => onPlan(null)}>
                {t("rhythm.session.noDateYet")}
              </button>
            </div>
            {laterOpen && (
              <DateField
                aria-label={t("rhythm.session.lookAheadStep.laterLabel")}
                min={laterMinKey}
                value={laterDraft ?? (pending && pending !== "none" && pending >= laterMinKey ? pending : laterMinKey)}
                onChange={(e) => (calendar === "jalali" ? commitLater(e.target.value) : setLaterDraft(e.target.value))}
                {...(calendar === "jalali"
                  ? {}
                  : {
                      onBlur: () => commitLater(laterDraft),
                      onKeyDown: (e: { key: string; preventDefault: () => void }) => {
                        if (e.key !== "Enter") return;
                        e.preventDefault();
                        commitLater(laterDraft);
                      },
                    })}
              />
            )}
          </div>

          {(canMoveUp || canMoveDown) && (
            <div className="space-y-1">
              <p className="text-xs font-medium text-muted-foreground">{t("rhythm.session.lookAheadStep.order")}</p>
              <div className="flex flex-wrap gap-2">
                {canMoveUp && (
                  <button type="button" className={step} onClick={() => onMove("up")}>
                    {t("rhythm.today.moveUp")}
                  </button>
                )}
                {canMoveDown && (
                  <button type="button" className={step} onClick={() => onMove("down")}>
                    {t("rhythm.today.moveDown")}
                  </button>
                )}
              </div>
            </div>
          )}

          <div className="space-y-1">
            <p className="text-xs font-medium text-muted-foreground">{t("rhythm.session.lookAheadStep.time")}</p>
            <Input
              type="time"
              dir="ltr"
              className="min-h-11"
              aria-label={t("rhythm.session.lookAheadStep.timeLabel", { title: action.title })}
              value={time}
              onChange={(e) => setTime(e.target.value)}
              onBlur={commitTime}
              onKeyDown={(e) => {
                if (e.key === "Enter") commitTime();
              }}
            />
          </div>

          <button type="button" className={cn(step, "font-medium")} onClick={onRemove}>
            {t("rhythm.session.lookAheadStep.remove")}
          </button>
        </div>
      )}
    </li>
  );
}
