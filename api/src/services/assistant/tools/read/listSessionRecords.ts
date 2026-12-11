import { pass } from "../../sight";
import { checkArgs, limitArg, rangeArgs } from "../args";
import type { ReadHandler } from "./types";

/** Rhythm sessions and the look-back answers (`DayRecord`), by date range (at most 92 days) or the latest. */
export const handle: ReadHandler = async (prisma, user, rawArgs) => {
  const args = checkArgs(rawArgs, ["fromDate", "toDate", "limit"]);
  const range = rangeArgs(args, false);
  const take = limitArg(args);
  const dateKey = range && { gte: range.from, lte: range.to };
  const [sessions, records] = await Promise.all([
    prisma.rhythmSession.findMany({
      where: { userId: user.id, ...(dateKey && { dateKey }) },
      select: {
        id: true,
        dateKey: true,
        startedAt: true,
        lookBackFromKey: true,
        lookBackToKey: true,
        lookBackFinishedAt: true,
        lookAheadDoneAt: true,
        nextDateKey: true,
        whenTime: true,
        place: true,
        completedAt: true,
      },
      orderBy: { dateKey: "desc" },
      take,
    }),
    prisma.dayRecord.findMany({
      where: { userId: user.id, ...(dateKey && { dateKey }), answer: { not: null } },
      select: {
        id: true,
        actionId: true,
        dateKey: true,
        answer: true,
        answeredAt: true,
        followUp: true,
        crossedAt: true,
        action: { select: { title: true } },
      },
      orderBy: { dateKey: "desc" },
      take,
    }),
  ]);
  return pass({
    sessions,
    answers: records.map(({ action, crossedAt, ...r }) => ({ ...r, actionTitle: action.title, crossed: crossedAt !== null })),
  });
};
