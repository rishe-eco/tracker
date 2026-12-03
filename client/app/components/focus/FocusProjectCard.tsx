import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { Badge } from "~/components/ui/badge";
import { Progress } from "~/components/ui/progress";
import { useAppDate } from "~/i18n/useAppDate";
import { parseDateOnly } from "~/utils/dateUtils";
import CrossOutControl, { CrossedTitle } from "~/components/rhythm/CrossOutControl";
import ActionRowActions from "~/components/rhythm/ActionRowActions";
import {
  NEXT_ACTIONS_SHOWN,
  hasCrossedPending,
  openActions,
  projectContext,
  projectProgress,
  type FocusAction,
  type FocusProject,
} from "./focusLogic";

type Props = {
  project: FocusProject;
  /** Crosses or uncrosses an action (SR1). Without it the control renders disabled. */
  onToggleCrossed?: (action: FocusAction, crossed: boolean) => void;
  /** Opens the reschedule popover for an action (B3), from the row's More menu. */
  onDayClick?: (action: FocusAction) => void;
  /** A delete from the row's More menu saved: the page reads the period again. */
  onChanged?: () => void;
  /** Rendered directly under a row — the reschedule popover's slot (B3). */
  renderBelowRow?: (action: FocusAction) => ReactNode;
  /** Opens the inline add form (B3). Without it "+ Action" isn't offered. */
  onAddAction?: () => void;
  /** The inline add form itself, shown in place of "+ Action" while open (B3). */
  addForm?: ReactNode;
  /** The card's ⋯ menu (B3). */
  menu?: ReactNode;
};

/**
 * One project in a focus period (spec §4.3; wireframes plate 1).
 *
 * Each row (feedback item 1): the title crosses the action out, the day is
 * shown as text, View opens the action and More holds the rest (Date and
 * time opens the reschedule popover, Note, Delete). Each control has exactly
 * one effect and none is nested inside another (AC-16). No status badge:
 * Tracker's "Ignored" badge would read as a nag here (spec decision 12).
 */
export default function FocusProjectCard({
  project,
  onToggleCrossed,
  onDayClick,
  onChanged,
  renderBelowRow,
  onAddAction,
  addForm,
  menu,
}: Props) {
  const { t } = useTranslation();
  const { fmt } = useAppDate();
  const { done, total, isDone } = projectProgress(project);
  const open = isDone ? [] : openActions(project.actions);
  const shown = open.slice(0, NEXT_ACTIONS_SHOWN);
  const hidden = open.length - shown.length;
  const ctx = projectContext(project);
  const projectHref = `/activities/project/${project.id}`;

  const contextLine = ctx.goal
    ? ctx.milestone
      ? `${ctx.goal} › ${ctx.milestone}`
      : ctx.goal
    : ctx.milestone ?? t("focus.noGoal");

  const addControl =
    addForm ??
    (onAddAction && !isDone ? (
      <button type="button" className="text-sm text-primary hover:underline" onClick={onAddAction}>
        {t("focus.addAction")}
      </button>
    ) : null);

  return (
    <article className="rounded-md border p-3 min-[360px]:p-4 shadow-sm space-y-2" data-testid={`focus-card-${project.id}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <Link to={projectHref} className="font-semibold text-sm hover:underline line-clamp-1">
            {project.title}
          </Link>
          <p className="text-xs text-muted-foreground truncate">{contextLine}</p>
        </div>
        {menu}
      </div>

      {isDone ? (
        <Badge className="bg-green-100 text-green-800">{t("focus.done")}</Badge>
      ) : total === 0 ? (
        <p className="text-sm text-muted-foreground">{t("focus.noActionsYet")}</p>
      ) : (
        <div className="space-y-1">
          <p className="text-sm">{t("focus.actionsDone", { done, total })}</p>
          <Progress value={(done / total) * 100} className="h-2" />
          {hasCrossedPending(project) && (
            <p className="text-xs text-muted-foreground">{t("rhythm.crossOut.movesAtNextSession")}</p>
          )}
        </div>
      )}

      {!isDone && total > 0 && shown.length === 0 && (
        <p className="text-sm text-muted-foreground">{t("focus.noNextActions")}</p>
      )}

      {shown.length > 0 && (
        <ul className="divide-y divide-dashed">
          {shown.map((a) => (
            <li key={a.id}>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 py-1.5 text-sm">
                <div className="min-w-0 flex-1 basis-16">
                  {a.reviewSetting !== "justToKnow" ? (
                    <CrossOutControl
                      crossed={Boolean(a.crossedPending)}
                      disabled={!onToggleCrossed}
                      onToggle={() => onToggleCrossed?.(a, !a.crossedPending)}
                      title={a.title}
                      className="truncate"
                    />
                  ) : (
                    <div className="truncate">
                      <CrossedTitle crossed={Boolean(a.crossedPending)}>{a.title}</CrossedTitle>
                    </div>
                  )}
                </div>
                <span data-testid="focus-row-day" className="shrink-0 rounded border px-1.5 py-0.5 text-xs text-muted-foreground">
                  {a.tbd ? fmt(parseDateOnly(a.tbd), "weekdayShortDayMonth") : t("focus.noDay")}
                </span>
                <ActionRowActions
                  action={a}
                  returnState={{ from: "focus" }}
                  onDateTime={onDayClick ? () => onDayClick(a) : undefined}
                  onChanged={onChanged}
                  onDeleted={onChanged}
                />
              </div>
              {renderBelowRow?.(a)}
            </li>
          ))}
        </ul>
      )}

      {(addControl || hidden > 0) && (
        <div className="flex items-center justify-between gap-2">
          <div>{addControl}</div>
          {hidden > 0 && (
            <Link to={projectHref} className="text-sm text-primary hover:underline">
              {t("focus.more", { count: hidden })}
            </Link>
          )}
        </div>
      )}
    </article>
  );
}
