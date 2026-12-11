import { dateKeyToDate } from "../../../focusPeriods";
import { addDays } from "../../../rhythm/days";
import { pass, sight } from "../../sight";
import { boolArg, checkArgs, limitArg, rangeArgs, stringArg } from "../args";
import type { ReadHandler } from "./types";

/**
 * Entries of one journal, newest first. `sight` runs on this call (AC-15); a journal
 * out of sight answers exactly as one that doesn't exist.
 */
export const handle: ReadHandler = async (prisma, user, rawArgs) => {
  const args = checkArgs(rawArgs, ["journalId", "fromDate", "toDate", "includeArchived", "limit"]);
  const journalId = stringArg(args, "journalId", true);
  const range = rangeArgs(args, false);
  const includeArchived = boolArg(args, "includeArchived");
  const take = limitArg(args);
  const ids = await sight(prisma, user);
  if (!ids.includes(journalId)) return pass({ found: false });
  const entries = await prisma.journalEntry.findMany({
    where: {
      journalId,
      ...(!includeArchived && { isArchived: false }),
      ...(range && { createdAt: { gte: dateKeyToDate(range.from), lt: dateKeyToDate(addDays(range.to, 1)) } }),
    },
    select: { id: true, body: true, createdAt: true, isArchived: true },
    orderBy: { createdAt: "desc" },
    take,
  });
  return pass({ found: true, entries });
};
