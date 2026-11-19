import { useTranslation } from "react-i18next";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical } from "lucide-react";
import CrossOutControl, { CrossedTitle } from "~/components/rhythm/CrossOutControl";
import NotSavedLine from "~/components/rhythm/NotSavedLine";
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
  canMoveUp: boolean;
  canMoveDown: boolean;
  menuOpen: boolean;
  onToggleMenu: () => void;
  onMove: (direction: "up" | "down") => void;
  onCrossToggle: () => void;
  crossSaveFailed: boolean;
  onCrossRetry: () => void;
}

/**
 * One row of Today's list (build plan §5 SR2): title, time, the amber
 * start-edge overlap mark (W5), project or source — or "just to know" (W4) —
 * and the cross-out control (SR1's, reused). The handle is a button that
 * opens Move up / Move down on a tap and drags on a hold (W6, W27); the drag
 * itself is wired by the parent's `DndContext` via `useSortable`.
 *
 * Deliberately thin: no Settings, Notes or the postpone/outsource/ignore/pass
 * menu `ActionPreview`'s old `showTodayOptions` branch carried — spec §4.1
 * lists only what's here, and the wireframes draw no more (build plan
 * "Decided here" #2).
 */
export default function TodayRow({
  item,
  canMoveUp,
  canMoveDown,
  menuOpen,
  onToggleMenu,
  onMove,
  onCrossToggle,
  crossSaveFailed,
  onCrossRetry,
}: TodayRowProps) {
  const { t } = useTranslation();
  const { action, crossed, overlaps } = item;
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: action.id,
  });

  // PD-19: never offer the control on a fated or "just to know" row — the
  // server refuses both anyway (convention 1's ensureOwned-style refusal).
  const canCross = action.actionFate == null && action.reviewSetting !== "justToKnow";
  const isJustToKnow = action.reviewSetting === "justToKnow";
  // W27: Move up / Move down are each hidden at the group's edge, so a row
  // alone in its group has no menu — its handle only drags (verify SR2).
  const hasMenu = canMoveUp || canMoveDown;

  const sourceLabel = isJustToKnow
    ? t("rhythm.today.justToKnow")
    : action.project?.title
      ? action.project.title
      : action.isGathered && action.sourceType === "routine"
        ? t("rhythm.today.sourceRoutine")
        : action.isGathered && action.sourceType === "interval"
          ? t("rhythm.today.sourceInterval")
          : null;

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <li
      ref={setNodeRef}
      style={style}
      data-testid="today-row"
      className={cn(
        "relative flex items-center gap-3 rounded-md border bg-card px-3 py-2",
        isDragging && "z-10 opacity-50"
      )}
    >
      {overlaps && (
        <span
          role="img"
          aria-label={t("rhythm.today.overlapsLabel")}
          data-testid="overlap-mark"
          className="absolute inset-y-1 start-0 w-1 rounded-s bg-amber-500"
        />
      )}
      {canCross ? (
        <CrossOutControl crossed={crossed} onToggle={onCrossToggle} title={action.title} />
      ) : (
        <span className="me-4 size-4 shrink-0" aria-hidden />
      )}
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-medium">
          <CrossedTitle crossed={crossed}>{action.title}</CrossedTitle>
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
      <div className="relative shrink-0" data-today-menu-root>
        <button
          type="button"
          {...attributes}
          {...listeners}
          onClick={hasMenu ? onToggleMenu : undefined}
          aria-label={t("rhythm.today.orderHandle", { title: action.title })}
          aria-haspopup={hasMenu ? "menu" : undefined}
          aria-expanded={hasMenu ? menuOpen : undefined}
          className="relative touch-none cursor-grab rounded p-1.5 text-muted-foreground before:absolute before:-inset-2 before:content-[''] hover:bg-muted hover:text-foreground active:cursor-grabbing"
        >
          <GripVertical className="h-4 w-4" />
        </button>
        {menuOpen && hasMenu && (
          <div
            role="menu"
            className="absolute end-0 top-full z-50 mt-1 min-w-28 rounded-md border bg-popover py-1 shadow-md"
          >
            {canMoveUp && (
              <button
                type="button"
                role="menuitem"
                className="w-full px-3 py-2 text-start text-sm hover:bg-muted"
                onClick={() => onMove("up")}
              >
                {t("rhythm.today.moveUp")}
              </button>
            )}
            {canMoveDown && (
              <button
                type="button"
                role="menuitem"
                className="w-full px-3 py-2 text-start text-sm hover:bg-muted"
                onClick={() => onMove("down")}
              >
                {t("rhythm.today.moveDown")}
              </button>
            )}
          </div>
        )}
      </div>
    </li>
  );
}
