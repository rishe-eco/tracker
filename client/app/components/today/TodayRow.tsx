import { useTranslation } from "react-i18next";
import CrossOutControl, { CrossedTitle } from "~/components/rhythm/CrossOutControl";
import NotSavedLine from "~/components/rhythm/NotSavedLine";
import ActionRowActions from "~/components/rhythm/ActionRowActions";
import { useSortableRow } from "~/components/rhythm/rowDrag";
import { cn } from "~/lib/utils";

export type TodayRowAction = {
  id: string;
  title: string;
  startTimeOfDay?: string | null;
  estimatedTimeMinutes?: number | null;
  isGathered?: boolean;
  sourceType?: string | null;
  actionFate?: string | null;
  crossedPending?: boolean | null;
  reviewSetting?: string | null;
  project?: { id: string; title: string } | null;
};

export type TodayRowItem = {
  action: TodayRowAction;
  crossed: boolean;
  overlaps: boolean;
};

interface TodayRowProps {
  item: TodayRowItem;
  /** The day the list shows: the date and time dialog's default day. */
  dateKey: string;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onMove: (direction: "up" | "down") => void;
  onCrossToggle: () => void;
  crossSaveFailed: boolean;
  onCrossRetry: () => void;
  /** A date, time or delete from the row's More menu saved: the list is read again. */
  onChanged: () => void;
}

/**
 * One row of Today's list (build plan §5 SR2, feedback items 1–3): the title,
 * which crosses the row out (SR1's control, now the title itself), the time,
 * the amber start-edge overlap mark (W5), project or source — or "just to
 * know" (W4) — and View and More on the right. More holds the date and time,
 * the note, Move up and Move down (each hidden at its group's edge, W27) and
 * Delete. The whole row is the drag handle: hold it, then drag (item 2); the
 * drag itself is wired by the parent's `DndContext`.
 */
export default function TodayRow({
  item,
  dateKey,
  canMoveUp,
  canMoveDown,
  onMove,
  onCrossToggle,
  crossSaveFailed,
  onCrossRetry,
  onChanged,
}: TodayRowProps) {
  const { t } = useTranslation();
  const { action, crossed, overlaps } = item;
  const { ref, style, rowProps, rowClassName, isDragging } = useSortableRow(action.id);

  // PD-19: never offer the control on a fated or "just to know" row — the
  // server refuses both anyway (convention 1's ensureOwned-style refusal).
  const canCross = action.actionFate == null && action.reviewSetting !== "justToKnow";
  const isJustToKnow = action.reviewSetting === "justToKnow";

  const sourceLabel = isJustToKnow
    ? t("rhythm.today.justToKnow")
    : action.project?.title
      ? action.project.title
      : action.isGathered && action.sourceType === "routine"
        ? t("rhythm.today.sourceRoutine")
        : action.isGathered && action.sourceType === "interval"
          ? t("rhythm.today.sourceInterval")
          : null;

  return (
    <li
      ref={ref}
      style={style}
      {...rowProps}
      data-testid="today-row"
      data-dragging={isDragging || undefined}
      className={cn("relative flex items-center gap-3 rounded-md border bg-card py-1 ps-3 pe-1", rowClassName)}
    >
      {overlaps && (
        <span
          role="img"
          aria-label={t("rhythm.today.overlapsLabel")}
          data-testid="overlap-mark"
          className="absolute inset-y-1 start-0 w-1 rounded-s bg-amber-500"
        />
      )}
      <div className="min-w-0 flex-1">
        <div className="text-sm font-medium">
          {canCross ? (
            <CrossOutControl crossed={crossed} onToggle={onCrossToggle} title={action.title} className="truncate" />
          ) : (
            <div className="truncate">
              <CrossedTitle crossed={crossed}>{action.title}</CrossedTitle>
            </div>
          )}
        </div>
        <div data-testid="today-row-meta" className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
          {action.startTimeOfDay && (
            <bdi dir="ltr" className="min-w-0 truncate">
              {action.startTimeOfDay}
            </bdi>
          )}
          {sourceLabel && <span className="min-w-0 truncate">{sourceLabel}</span>}
        </div>
        {crossSaveFailed && <NotSavedLine onRetry={onCrossRetry} />}
      </div>
      <ActionRowActions
        action={action}
        dateKey={dateKey}
        returnState={{ from: "today" }}
        onChanged={onChanged}
        onDeleted={onChanged}
        onMoveUp={canMoveUp ? () => onMove("up") : undefined}
        onMoveDown={canMoveDown ? () => onMove("down") : undefined}
      />
    </li>
  );
}
