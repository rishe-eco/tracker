import { pass } from "../../sight";
import { checkArgs, limitArg, parseJson } from "../args";
import type { ReadHandler } from "./types";

export const handle: ReadHandler = async (prisma, user, rawArgs) => {
  const args = checkArgs(rawArgs, ["limit"]);
  const take = limitArg(args);
  const [intervals, routines] = await Promise.all([
    prisma.interval.findMany({
      where: { userId: user.id },
      select: {
        id: true,
        title: true,
        status: true,
        estimatedTimeMinutes: true,
        endTime: true,
        repeatValue: true,
        repeatUnit: true,
        customRepeatDates: true,
        customRepeatRule: true,
        predictedToDoTime: true,
        goalId: true,
        milestoneId: true,
        projectId: true,
      },
      orderBy: { createdAt: "asc" },
      take,
    }),
    prisma.routine.findMany({
      where: { userId: user.id },
      select: { id: true, title: true, status: true, estimatedTimeMinutes: true, endTime: true, timeOfDayBlocks: true, timerDurationMinutes: true },
      orderBy: { createdAt: "asc" },
      take,
    }),
  ]);
  return pass({
    intervals: intervals.map(({ customRepeatDates, customRepeatRule, ...i }) => ({
      ...i,
      customRepeatDates: parseJson(customRepeatDates),
      customRepeatRule: parseJson(customRepeatRule),
    })),
    routines: routines.map(({ timeOfDayBlocks, ...r }) => ({ ...r, timeOfDayBlocks: parseJson(timeOfDayBlocks) })),
  });
};
