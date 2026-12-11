import { pass } from "../../sight";
import { checkArgs, limitArg, parseJson } from "../args";
import type { ReadHandler } from "./types";

/**
 * Noticing: the day-one frame, and the sittings with their passes, everything the
 * person wrote about what they saw and what they had to give. Left out on purpose:
 * - `motiveNote`, the Reflect handoff answer (AC-13);
 * - `person`, a third party: Noticing's spec §7 allows no second reader, and any
 *   sharing must de-identify it first;
 * - `caughtTypes` and `NoticingState`, the catch bookkeeping: never aggregated
 *   across passes and never shown (Noticing's spec §12, the schema comment), and a
 *   model reading every sitting would do both.
 */
export const handle: ReadHandler = async (prisma, user, rawArgs) => {
  const args = checkArgs(rawArgs, ["limit"]);
  const [frame, sittings] = await Promise.all([
    prisma.noticingFrame.findUnique({
      where: { userId: user.id },
      select: { moment: true, unsaidNeed: true, visibleCues: true, wishedInstead: true, welcomeGuess: true, completedAt: true },
    }),
    prisma.noticingSitting.findMany({
      where: { userId: user.id },
      select: {
        id: true,
        createdAt: true,
        completedAt: true,
        wasPrompted: true,
        entries: {
          select: { passIndex: true, place: true, observation: true, need: true, smallThing: true, capacityTags: true },
          orderBy: { passIndex: "asc" },
        },
      },
      orderBy: { createdAt: "desc" },
      take: limitArg(args),
    }),
  ]);
  return pass({
    frame: frame && { ...frame, visibleCues: parseJson(frame.visibleCues) },
    sittings: sittings.map((s) => ({
      ...s,
      entries: s.entries.map((e) => ({ ...e, capacityTags: parseJson(e.capacityTags) })),
    })),
  });
};
