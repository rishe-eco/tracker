import { pass } from "../../sight";
import { checkArgs, limitArg } from "../args";
import type { ReadHandler } from "./types";

/**
 * Noticing sittings and their passes. Left out on purpose: `motiveNote` (the Reflect
 * handoff answer, AC-13), `person` (a third party, free text, kept un-indexed by design),
 * and the catch bookkeeping.
 */
export const handle: ReadHandler = async (prisma, user, rawArgs) => {
  const args = checkArgs(rawArgs, ["limit"]);
  const sittings = await prisma.noticingSitting.findMany({
    where: { userId: user.id },
    select: {
      id: true,
      createdAt: true,
      completedAt: true,
      entries: {
        select: { passIndex: true, place: true, observation: true, need: true, smallThing: true },
        orderBy: { passIndex: "asc" },
      },
    },
    orderBy: { createdAt: "desc" },
    take: limitArg(args),
  });
  return pass({ sittings });
};
