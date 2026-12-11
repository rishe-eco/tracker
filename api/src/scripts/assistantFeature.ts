/**
 * Allows or revokes a feature for one account (AI assistant build plan §5 AA0,
 * spec AC-2). No GraphQL operation does this; on the box it is the founder's:
 *
 *   node dist/scripts/assistantFeature.js allow  --email <email> --key assistant
 *   node dist/scripts/assistantFeature.js revoke --email <email> --key assistant
 *
 * Exit 1 for an unknown key or email, or a malformed call. Revoke also turns
 * the feature off. Prints no email back.
 */
import { PrismaClient } from "@prisma/client";
import { allowFeature, FEATURE_KEYS, isFeatureKey, revokeFeature } from "../services/assistant/features";
import { normalizeEmail } from "../utils/email";

function arg(argv: string[], name: string): string | undefined {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : undefined;
}

/** Returns the exit code. `argv` is the arguments after the script's name. */
export async function run(argv: string[], prisma: PrismaClient): Promise<number> {
  const verb = argv[0];
  const typed = arg(argv, "email");
  const email = typed === undefined ? undefined : normalizeEmail(typed);
  const key = arg(argv, "key");
  if ((verb !== "allow" && verb !== "revoke") || !email || !key) {
    console.error("Usage: assistantFeature <allow|revoke> --email <email> --key <key>");
    return 1;
  }
  if (!isFeatureKey(key)) {
    console.error(`Unknown feature key. Known: ${FEATURE_KEYS.join(", ")}.`);
    return 1;
  }
  const user = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (!user) {
    console.error("No user with that email.");
    return 1;
  }
  if (verb === "allow") await allowFeature(prisma, user.id, key);
  else await revokeFeature(prisma, user.id, key);
  console.log(`${verb === "allow" ? "Allowed" : "Revoked"} ${key}.`);
  return 0;
}

async function main(): Promise<void> {
  const prisma = new PrismaClient();
  try {
    process.exitCode = await run(process.argv.slice(2), prisma);
  } catch (e) {
    console.error((e as Error).message);
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  void main();
}
