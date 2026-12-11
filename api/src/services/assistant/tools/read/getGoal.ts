import { pass } from "../../sight";
import { checkArgs, stringArg } from "../args";
import type { ReadHandler } from "./types";

export const handle: ReadHandler = async (prisma, user, rawArgs) => {
  const args = checkArgs(rawArgs, ["goalId"]);
  const goalId = stringArg(args, "goalId", true);
  const goal = await prisma.goal.findFirst({
    where: { id: goalId, userId: user.id },
    select: {
      id: true,
      title: true,
      dod: true,
      isGoalGroup: true,
      parentGoalId: true,
      parentMilestoneId: true,
      startDate: true,
      endDate: true,
      milestones: { select: { id: true, title: true, doa: true, order: true, isLast: true, predictionDate: true }, orderBy: { order: "asc" } },
      projects: { select: { id: true, title: true, dod: true, milestoneId: true }, orderBy: { createdAt: "asc" }, take: 100 },
      childGoals: { select: { id: true, title: true }, orderBy: { createdAt: "asc" }, take: 100 },
    },
  });
  if (!goal) return pass({ found: false });
  return pass({ found: true, goal });
};
