/** What a read tool shows of an action: the fields a person would say aloud, no gathering internals. */
import { plannedDayKey } from "../../../rhythm/days";

export const ACTION_SELECT = {
  id: true,
  title: true,
  done: true,
  priority: true,
  estimatedTimeMinutes: true,
  startTimeOfDay: true,
  projectId: true,
  actionFate: true,
  isGathered: true,
  sourceType: true,
  tbd: true,
  forDate: true,
} as const;

interface ActionRow {
  id: string;
  title: string;
  done: boolean;
  priority: string;
  estimatedTimeMinutes: number | null;
  startTimeOfDay: string | null;
  projectId: string | null;
  actionFate: string | null;
  isGathered: boolean;
  sourceType: string | null;
  tbd: Date | null;
  forDate: Date | null;
}

export function shapeAction(a: ActionRow) {
  const { tbd, forDate, isGathered, ...rest } = a;
  return { ...rest, gathered: isGathered, plannedDate: plannedDayKey({ isGathered, tbd, forDate }) };
}
