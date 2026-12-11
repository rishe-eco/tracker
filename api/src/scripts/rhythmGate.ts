/**
 * The record query (session-rhythm build plan §5 SR8): prints the gate's
 * measures for one user over 28 days. Read-only.
 *
 *   node dist/scripts/rhythmGate.js --email <email> --from <YYYY-MM-DD>
 *
 * Never point it at a database in a lane; on the box it is the founder's.
 */
import { PrismaClient } from "@prisma/client";
import { assertDateKey } from "../services/rhythm/days";
import { formatGateReport, gateReport, loadGateData } from "../services/rhythm/gateReport";
import { normalizeEmail } from "../utils/email";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main(): Promise<void> {
  const prisma = new PrismaClient();
  try {
    const email = arg("email");
    const from = arg("from");
    assertDateKey(from);
    const user = email ? await prisma.user.findUnique({ where: { email: normalizeEmail(email) } }) : null;
    if (!user) throw new Error("No user with that email.");
    const data = await loadGateData(prisma, user.id, from);
    console.log(formatGateReport(gateReport(data, from)));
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
