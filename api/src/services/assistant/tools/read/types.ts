import type { PrismaClient } from "@prisma/client";
import type { SightUser } from "../../sight";

/** Every read tool's handler: `(prisma, user, args)`, ending `return pass(…)`. */
export type ReadHandler = (prisma: PrismaClient, user: SightUser, args: unknown) => Promise<unknown>;
