import { pass } from "../../sight";
import { checkArgs, limitArg, stringArg } from "../args";
import type { ReadHandler } from "./types";

/** Projects, all or under one goal. Explicit fields, and never `journals`. */
export const handle: ReadHandler = async (prisma, user, rawArgs) => {
  const args = checkArgs(rawArgs, ["goalId", "limit"]);
  const goalId = stringArg(args, "goalId");
  const projects = await prisma.project.findMany({
    where: { userId: user.id, ...(goalId && { OR: [{ goalId }, { milestone: { goalId } }] }) },
    select: {
      id: true,
      title: true,
      dod: true,
      type: true,
      priority: true,
      goalId: true,
      milestoneId: true,
      goal: { select: { id: true, title: true } },
      milestone: { select: { id: true, title: true, goalId: true } },
    },
    orderBy: { createdAt: "asc" },
    take: limitArg(args),
  });
  return pass({ projects });
};
