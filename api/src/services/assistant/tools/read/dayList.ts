import { dayList } from "../../../rhythm/dayList";
import { pass } from "../../sight";
import { checkArgs, dateArg } from "../args";
import type { ReadHandler } from "./types";

/** The existing day-list service for one day, its rows mapped through `pass`. */
export const handle: ReadHandler = async (prisma, user, rawArgs) => {
  const args = checkArgs(rawArgs, ["date"]);
  const date = dateArg(args, "date", true)!;
  const rows = await dayList(prisma, user.id, date);
  return pass({
    date,
    rows: rows.map(({ action, crossed, overlaps }) => ({
      id: action.id,
      title: action.title,
      done: action.done,
      priority: action.priority,
      startTimeOfDay: action.startTimeOfDay,
      estimatedTimeMinutes: action.estimatedTimeMinutes,
      projectId: action.projectId,
      projectTitle: action.project?.title ?? null,
      crossed,
      overlaps,
    })),
  });
};
