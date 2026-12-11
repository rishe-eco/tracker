import { pass } from "../../sight";
import { checkArgs, limitArg } from "../args";
import type { ReadHandler } from "./types";

export const handle: ReadHandler = async (prisma, user, rawArgs) => {
  const args = checkArgs(rawArgs, ["limit"]);
  const periods = await prisma.focusPeriod.findMany({
    where: { userId: user.id },
    select: {
      id: true,
      title: true,
      startDate: true,
      endDate: true,
      lookbackAnswer: true,
      projects: { select: { projectId: true } },
    },
    orderBy: { startDate: "desc" },
    take: limitArg(args),
  });
  return pass({ focusPeriods: periods.map(({ projects, ...p }) => ({ ...p, projectIds: projects.map((x) => x.projectId) })) });
};
