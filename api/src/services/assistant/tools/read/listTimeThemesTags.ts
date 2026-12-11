import { pass } from "../../sight";
import { checkArgs, limitArg, parseJson } from "../args";
import type { ReadHandler } from "./types";

export const handle: ReadHandler = async (prisma, user, rawArgs) => {
  const args = checkArgs(rawArgs, ["limit"]);
  const take = limitArg(args);
  const [timeThemes, tags] = await Promise.all([
    prisma.timeTheme.findMany({
      where: { userId: user.id },
      select: {
        id: true,
        title: true,
        status: true,
        startTimeOfDay: true,
        endTimeOfDay: true,
        repeatValue: true,
        repeatUnit: true,
        customRepeatRule: true,
        endTime: true,
        tags: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: "asc" },
      take,
    }),
    prisma.tag.findMany({
      where: { userId: user.id },
      select: { id: true, name: true, color: true },
      orderBy: { createdAt: "asc" },
      take,
    }),
  ]);
  return pass({ timeThemes: timeThemes.map(({ customRepeatRule, ...t }) => ({ ...t, customRepeatRule: parseJson(customRepeatRule) })), tags });
};
