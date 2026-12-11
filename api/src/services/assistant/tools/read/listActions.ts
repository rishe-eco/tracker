import { dateKeyToDate } from "../../../focusPeriods";
import { addDays } from "../../../rhythm/days";
import { pass } from "../../sight";
import { checkArgs, limitArg, rangeArgs, stringArg, ToolArgumentError } from "../args";
import { ACTION_SELECT, shapeAction } from "./shared";
import type { ReadHandler } from "./types";

/** Actions planned in a date range (at most 92 days), or an action's project, or both. */
export const handle: ReadHandler = async (prisma, user, rawArgs) => {
  const args = checkArgs(rawArgs, ["fromDate", "toDate", "projectId", "limit"]);
  const range = rangeArgs(args, false);
  const projectId = stringArg(args, "projectId");
  if (!range && !projectId) throw new ToolArgumentError("BAD_ARGUMENT", "Give fromDate and toDate, or projectId.");
  // An action's planned day is `forDate` when gathered and `tbd` otherwise (D-21).
  const planned = range && {
    gte: dateKeyToDate(range.from),
    lt: dateKeyToDate(addDays(range.to, 1)),
  };
  const rows = await prisma.action.findMany({
    where: {
      userId: user.id,
      ...(projectId && { projectId }),
      ...(planned && { OR: [{ isGathered: false, tbd: planned }, { isGathered: true, forDate: planned }] }),
    },
    select: ACTION_SELECT,
    orderBy: [{ tbd: "asc" }, { createdAt: "asc" }],
    take: limitArg(args),
  });
  return pass({ actions: rows.map(shapeAction) });
};
