import { pass } from "../../sight";
import { checkArgs, stringArg } from "../args";
import { ACTION_SELECT, shapeAction } from "./shared";
import type { ReadHandler } from "./types";

export const handle: ReadHandler = async (prisma, user, rawArgs) => {
  const args = checkArgs(rawArgs, ["actionId"]);
  const actionId = stringArg(args, "actionId", true);
  const action = await prisma.action.findFirst({
    where: { id: actionId, userId: user.id },
    select: {
      ...ACTION_SELECT,
      project: { select: { id: true, title: true, dod: true } },
      tags: { select: { id: true, name: true } },
    },
  });
  if (!action) return pass({ found: false });
  const { project, tags, ...rest } = action;
  return pass({ found: true, action: { ...shapeAction(rest), project, tags } });
};
