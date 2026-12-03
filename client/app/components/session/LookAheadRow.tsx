import { useState, type SyntheticEvent } from "react";
import { useTranslation } from "react-i18next";
import { DateField } from "~/components/ui/date-field";
import { Input } from "~/components/ui/input";
import NotSavedLine from "~/components/rhythm/NotSavedLine";
import ActionRowActions from "~/components/rhythm/ActionRowActions";
import { useSortableRow } from "~/components/rhythm/rowDrag";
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
  /** The date and time panel under the row is open. */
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
  /** A delete from the More menu saved: the view is read again. */
  onDeleted: () => void;
  /** Tailwind classes of the Time Theme band this row's start time falls in (D-14), if any. */
  band: string | null;
  /** What was last chosen for the row's day while its save is out or has failed: a day key or "none". */
  pending: string | null;
  /** The row's save failed: its own line, with this as Try again (W29). */
  onRetry: (() => void) | null;
};

// Presses inside the panel are the panel's: they never pick the row up.
const stop = (e: SyntheticEvent) => e.stopPropagation();

/**
 * One look-ahead row (build plan §5 SR7, W23, W24, W27; feedback items 1 and
 * 2): Today's row without its cross-out, View and More on the right, and the
 * whole row as the drag handle. More's "Date and time" opens Move to, Later,
 * No date yet and Time under the row; the panel is part of the row's flow, not
 * a floating menu, so it can't run off a narrow screen. Move up, Move down,
 * Note, Remove and Delete are in More itself. A row keeps where it is until
 * its save lands, and a failed save says so under it.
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
  onDeleted,
  band,
  pending,
  onRetry,
}: Props) {
  const { t } = useTranslation();
  const { action, overlaps } = item;
  const { ref, style, rowProps, rowClassName, isDragging } = useSortableRow(action.id);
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
      ref={ref}
      style={style}
      {...rowProps}
      data-testid="look-ahead-row"
      data-dragging={isDragging || undefined}
      className={cn("relative rounded-md border bg-card", band, rowClassName)}
    >
      {overlaps && (
        <span
          role="img"
          aria-label={t("rhythm.today.overlapsLabel")}
          data-testid="overlap-mark"
          className="absolute inset-y-1 start-0 w-1 rounded-s bg-amber-500"
        />
      )}
      <div className="flex min-h-11 items-center gap-1 py-1 ps-3 pe-1">
        <div className="min-w-0 flex-1">
          <div className="break-words text-sm font-medium">{action.title}</div>
          {(action.startTimeOfDay || sourceLabel) && (
            <div className="flex min-w-0 flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
              {action.startTimeOfDay && <bdi dir="ltr">{action.startTimeOfDay}</bdi>}
              {sourceLabel && <span className="min-w-0 break-words">{sourceLabel}</span>}
            </div>
          )}
        </div>
        <ActionRowActions
          action={action}
          dateKey={dateKey}
          returnState={{ from: "session" }}
          onDateTime={onToggleMenu}
          onDeleted={onDeleted}
          onMoveUp={canMoveUp ? () => onMove("up") : undefined}
          onMoveDown={canMoveDown ? () => onMove("down") : undefined}
          extraItems={[{ key: "remove", label: t("rhythm.session.lookAheadStep.remove"), onSelect: onRemove }]}
        />
      </div>
      {onRetry && <NotSavedLine className="px-3 pb-1.5" onRetry={onRetry} />}

      {menuOpen && (
        <div
          data-testid="look-ahead-row-panel"
          className="space-y-3 border-t px-3 py-3"
          onPointerDown={stop}
          onMouseDown={stop}
          onTouchStart={stop}
          onKeyDown={stop}
        >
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

          <button type="button" className={cn(step, "font-medium")} onClick={onToggleMenu}>
            {t("rhythm.row.close")}
          </button>
        </div>
      )}
    </li>
  );
}
