import { pass } from "../../sight";
import { checkArgs, stringArg } from "../args";
import type { ReadHandler } from "./types";

export const handle: ReadHandler = async (prisma, user, rawArgs) => {
  const args = checkArgs(rawArgs, ["projectId"]);
  const projectId = stringArg(args, "projectId", true);
  const project = await prisma.project.findFirst({
    where: { id: projectId, userId: user.id },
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
      tags: { select: { id: true, name: true } },
      actions: {
        select: { id: true, title: true, done: true, priority: true, tbd: true, forDate: true, isGathered: true, actionFate: true },
        orderBy: { createdAt: "asc" },
        take: 100,
      },
    },
  });
  if (!project) return pass({ found: false });
  const { actions, ...rest } = project;
  return pass({
    found: true,
    project: rest,
    actions: actions.map(({ tbd, forDate, isGathered, ...a }) => ({ ...a, plannedDate: isGathered ? forDate : tbd })),
  });
};
