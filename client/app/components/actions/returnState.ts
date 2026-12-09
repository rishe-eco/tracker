/**
 * Where the action form goes back to: passed as location state by whatever
 * opened it (a row's View, a project's Manage), read by `ActionForm` for its
 * Back link, Cancel and Save. Anything else, or nothing, goes back to the
 * actions list.
 */
export type ActionReturnState =
  | { from: "project"; projectId: string; goalId?: string }
  | { from: "goal"; goalId: string; milestoneId?: string }
  | { from: "today" }
  | { from: "focus" }
  | { from: "session" };

function asReturnState(state: unknown): ActionReturnState | null {
  return state && typeof state === "object" && "from" in state ? (state as ActionReturnState) : null;
}

export function actionReturnPath(state: unknown): string {
  const s = asReturnState(state);
  if (s?.from === "project" && s.projectId) return `/activities/project/${s.projectId}`;
  if (s?.from === "goal" && s.goalId)
    return s.milestoneId ? `/activities/goal/${s.goalId}/milestone/${s.milestoneId}` : `/activities/goal/${s.goalId}`;
  if (s?.from === "today") return "/today";
  if (s?.from === "focus") return "/focus";
  if (s?.from === "session") return "/session";
  return "/activities/actions";
}

/**
 * The location state to go back with. A project opened from a goal keeps that
 * goal, so the project's own Back still leads to the goal.
 */
export function actionReturnNavState(state: unknown): { from: "goal"; goalId: string } | undefined {
  const s = asReturnState(state);
  return s?.from === "project" && s.goalId ? { from: "goal", goalId: s.goalId } : undefined;
}

export function actionReturnLabel(state: unknown, t: (k: string) => string): string {
  const s = asReturnState(state);
  if (s?.from === "project") return `← ${t("actions.backToProject")}`;
  if (s?.from === "goal") return `← ${t("actions.backToGoal")}`;
  if (s?.from === "today") return `← ${t("actions.backToToday")}`;
  if (s?.from === "focus") return `← ${t("actions.backToFocus")}`;
  if (s?.from === "session") return `← ${t("actions.backToSession")}`;
  return `← ${t("actions.backToActions")}`;
}
