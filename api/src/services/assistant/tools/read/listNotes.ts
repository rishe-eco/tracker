import { pass } from "../../sight";
import { checkArgs, enumArg, limitArg, stringArg } from "../args";
import type { ReadHandler } from "./types";

export const NOTE_ENTITY_TYPES = ["action", "project", "goal", "milestone", "routine", "interval"] as const;

/** Notes on one item. `Note` is polymorphic: always filtered by the person AND the entity, never the entity alone. */
export const handle: ReadHandler = async (prisma, user, rawArgs) => {
  const args = checkArgs(rawArgs, ["entityType", "entityId", "limit"]);
  const entityType = enumArg(args, "entityType", NOTE_ENTITY_TYPES, true)!;
  const entityId = stringArg(args, "entityId", true);
  const notes = await prisma.note.findMany({
    where: { userId: user.id, entityType, entityId },
    select: { id: true, entityType: true, entityId: true, body: true, createdAt: true, updatedAt: true },
    orderBy: { createdAt: "asc" },
    take: limitArg(args),
  });
  return pass({ notes });
};
