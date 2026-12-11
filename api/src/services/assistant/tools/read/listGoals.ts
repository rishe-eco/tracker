import { pass } from "../../sight";
import { checkArgs, limitArg } from "../args";
import type { ReadHandler } from "./types";

/** Goals with their milestones. Explicit fields, and never `journals` (a linked journal may be shared). */
export const handle: ReadHandler = async (prisma, user, rawArgs) => {
  const args = checkArgs(rawArgs, ["limit"]);
  const goals = await prisma.goal.findMany({
    where: { userId: user.id },
    select: {
      id: true,
      title: true,
      dod: true,
      isGoalGroup: true,
      parentGoalId: true,
      startDate: true,
      endDate: true,
      milestones: { select: { id: true, title: true, doa: true, order: true, isLast: true, predictionDate: true }, orderBy: { order: "asc" } },
    },
    orderBy: { createdAt: "asc" },
    take: limitArg(args),
  });
  return pass({ goals });
};
