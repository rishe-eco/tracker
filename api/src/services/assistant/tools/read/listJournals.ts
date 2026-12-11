import { pass, sight } from "../../sight";
import { boolArg, checkArgs, limitArg } from "../args";
import type { ReadHandler } from "./types";

/** The person's unshared journals: those `sight` names, run on this call. No access list, no linked goal's own fields. */
export const handle: ReadHandler = async (prisma, user, rawArgs) => {
  const args = checkArgs(rawArgs, ["includeArchived", "limit"]);
  const includeArchived = boolArg(args, "includeArchived");
  const ids = await sight(prisma, user);
  const journals = await prisma.journal.findMany({
    where: { id: { in: ids }, ...(!includeArchived && { isArchived: false }) },
    select: {
      id: true,
      title: true,
      description: true,
      isArchived: true,
      linkedGoalId: true,
      linkedProjectId: true,
      createdAt: true,
      _count: { select: { entries: true } },
    },
    orderBy: { createdAt: "desc" },
    take: limitArg(args),
  });
  return pass({ journals: journals.map(({ _count, ...j }) => ({ ...j, entryCount: _count.entries })) });
};
