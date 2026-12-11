import { pass } from "../../sight";
import { checkArgs, limitArg } from "../args";
import type { ReadHandler } from "./types";

export const handle: ReadHandler = async (prisma, user, rawArgs) => {
  const args = checkArgs(rawArgs, ["limit"]);
  const sittings = await prisma.loopSitting.findMany({
    where: { userId: user.id },
    select: {
      id: true,
      createdAt: true,
      completedAt: true,
      entries: {
        select: { passIndex: true, bodyLocation: true, bodyTexture: true, feelingWord: true, need: true, smallAction: true },
        orderBy: { passIndex: "asc" },
      },
    },
    orderBy: { createdAt: "desc" },
    take: limitArg(args),
  });
  return pass({ sittings });
};
