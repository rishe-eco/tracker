/**
 * Seeds the fictional `.test` account the assistant is built and tested on
 * (AI assistant build plan §5 AA1, spec AC-23): goals, milestones, a project,
 * actions over the coming week, a session record, an unshared journal, a shared
 * journal, a Reflect entry, Noticing and loop rows, and allowance for
 * `assistant`. The Reflect entry and the shared journal carry the markers of
 * AC-13 and AC-14.
 *
 *   npx ts-node src/scripts/seedAssistantTest.ts --password <password>
 *
 * Refuses, before touching the database, when NODE_ENV is `production` (the
 * box's container runs there, D-18) or when there is no password. Idempotent by
 * email: a second run creates nothing, re-allows `assistant` and says the
 * account exists. Exit 1 for a refusal. The password is never printed.
 */
import bcrypt from "bcrypt";
import { PrismaClient } from "@prisma/client";
import { SALT_ROUNDS } from "../graphql/auth";
import { allowFeature } from "../services/assistant/features";
import { ensureLoopState } from "../services/feelingsNeeds/state";
import { ensureNoticingState } from "../services/noticing/state";
import { ensureReflectState } from "../services/reflect/state";
import { addDays } from "../services/rhythm/days";
import { dateKeyToDate, toDateKey } from "../services/focusPeriods";

export const SEED_EMAIL = "founder@assistant.test";
export const SEED_PARTNER_EMAIL = "partner@assistant.test";
export const MARKER_REFLECT = "MARKER-REFLECT-7Q2";
export const MARKER_SHARED = "MARKER-SHARED-9K4";

export interface SeedOptions {
  password: string | undefined;
  now: Date;
  /** Defaults to `process.env.NODE_ENV`. */
  nodeEnv?: string | undefined;
}

export interface SeedResult {
  userId: string;
  created: boolean;
}

/** Throws before any database call when the seed must not run. */
export function assertSeedAllowed(password: string | undefined, nodeEnv: string | undefined): asserts password is string {
  if (nodeEnv === "production") throw new Error("The assistant test seed doesn't run in production.");
  if (!password) throw new Error("A password is needed: --password <password>.");
}

export async function seedAssistantTest(prisma: PrismaClient, opts: SeedOptions): Promise<SeedResult> {
  const nodeEnv = "nodeEnv" in opts ? opts.nodeEnv : process.env.NODE_ENV;
  assertSeedAllowed(opts.password, nodeEnv);

  const existing = await prisma.user.findUnique({ where: { email: SEED_EMAIL }, select: { id: true } });
  if (existing) {
    await allowFeature(prisma, existing.id, "assistant");
    return { userId: existing.id, created: false };
  }

  const today = toDateKey(opts.now);
  const user = await prisma.user.create({
    data: { email: SEED_EMAIL, name: "Founder", password: await bcrypt.hash(opts.password, SALT_ROUNDS) },
  });
  const userId = user.id;

  // Goals, milestones, a project: the shape createGoal / createMilestone / createProject write.
  const goal = await prisma.goal.create({
    data: {
      userId,
      title: "Launch the garden stall",
      dod: "The stall has opened on three Saturdays and sold out once.",
      startDate: dateKeyToDate(today),
      endDate: dateKeyToDate(addDays(today, 90)),
    },
  });
  const milestone = await prisma.milestone.create({
    data: { goalId: goal.id, title: "First stand built", doa: "The stand is built and carried to the market.", order: 0 },
  });
  await prisma.milestone.create({
    data: { goalId: goal.id, title: "Stall launched", doa: "Opening day is done.", order: 1, isLast: true },
  });
  const books = await prisma.goal.create({
    data: { userId, title: "Read twelve books", dod: "Twelve books finished by the end of the year." },
  });
  // A second project straight under a goal, so both project scopes exist (found at verify AA1).
  await prisma.project.create({
    data: { userId, title: "Pick the reading list", dod: "Twelve titles chosen.", goalId: books.id },
  });
  const project = await prisma.project.create({
    data: { userId, title: "Build the stand", dod: "A folding stand that fits the car.", milestoneId: milestone.id },
  });

  // Actions over the coming week, in the shape a planned action has: tbd at UTC midnight and firstDueKey set.
  const titles = [
    "Measure the car boot",
    "Buy timber",
    "Cut the legs",
    "Sand the top",
    "Oil the wood",
    "Test the folding hinge",
    "Load the stand into the car",
  ];
  const actions = [];
  for (let i = 0; i < titles.length; i++) {
    const key = addDays(today, i);
    actions.push(
      await prisma.action.create({
        data: {
          userId,
          projectId: project.id,
          title: titles[i],
          tbd: dateKeyToDate(key),
          firstDueKey: key,
          estimatedTimeMinutes: 30 + i * 15,
          startTimeOfDay: i % 2 === 0 ? "09:00" : "16:30",
          priority: i === 0 ? "P" : "S",
        },
      })
    );
  }
  await prisma.note.create({
    data: { userId, entityType: "action", entityId: actions[1].id, body: "Ask about offcuts at the yard." },
  });

  // One finished session record (the rhythm's session, resumable while open; this one is closed).
  const sessionDay = addDays(today, -3);
  await prisma.rhythmSession.create({
    data: {
      userId,
      dateKey: sessionDay,
      startedAt: dateKeyToDate(sessionDay),
      lookBackFromKey: addDays(sessionDay, -3),
      lookBackToKey: addDays(sessionDay, -1),
      lookBackStartedAt: dateKeyToDate(sessionDay),
      lookBackFinishedAt: dateKeyToDate(sessionDay),
      lookAheadDoneAt: dateKeyToDate(sessionDay),
      nextDateKey: addDays(sessionDay, 3),
      completedAt: dateKeyToDate(sessionDay),
    },
  });
  // What ensureRhythm and finishSession leave behind: a switch date no later than the
  // session, and the next due date. Without it the rhythm reads "first" (found at verify AA1).
  await prisma.rhythmState.create({
    data: { userId, switchDateKey: addDays(sessionDay, -3), spacingDays: 3, nextDueKey: addDays(sessionDay, 3) },
  });

  // Journals: the access list is what the app reads (createJournal writes the creator's email onto it).
  await prisma.journal.create({
    data: {
      title: "Private notes",
      description: "Only mine.",
      defaultForUserId: userId,
      accessList: { create: [{ userEmail: SEED_EMAIL }] },
      entries: { create: [{ body: "The first Saturday went better than I expected." }] },
    },
  });
  await prisma.journal.create({
    data: {
      title: `Stall plans ${MARKER_SHARED}`,
      description: "Shared with my partner.",
      linkedGoalId: goal.id,
      accessList: { create: [{ userEmail: SEED_EMAIL }, { userEmail: SEED_PARTNER_EMAIL }] },
      entries: { create: [{ body: `We settled the opening day and the prices. ${MARKER_SHARED}` }] },
    },
  });

  // Reflect: one closed entry, the way a finished one reads. The state row is what the first start writes.
  await ensureReflectState(prisma, userId);
  await prisma.reflectEntry.create({
    data: {
      userId,
      step: "close",
      scene: "A quiet moment at the market.",
      story: `I told myself nobody would stop at the stand. ${MARKER_REFLECT}`,
      close: "I can set it up anyway.",
      outcome: "finished",
      closedAt: opts.now,
    },
  });

  // Noticing and the feelings loop: a completed sitting each, with one pass.
  await ensureNoticingState(prisma, userId);
  await prisma.noticingSitting.create({
    data: {
      userId,
      completedAt: opts.now,
      entries: { create: { passIndex: 0, place: "the market", person: "a neighbour", observation: "She slowed at the stall and smiled.", need: "connection" } },
    },
  });
  await ensureLoopState(prisma, userId);
  // The loop's startSitting refuses before the Day-1 frame, so a completed sitting implies one (found at verify AA1).
  await prisma.frameCompletion.create({ data: { userId } });
  await prisma.loopSitting.create({
    data: {
      userId,
      completedAt: opts.now,
      entries: {
        create: {
          passIndex: 0,
          bodyLocation: "chest",
          bodyTexture: "tight",
          feelingWord: "nervous",
          feelingSource: "palette",
          need: "support",
          needSource: "palette",
          smallAction: "Ask my partner to come on the first Saturday.",
        },
      },
    },
  });

  await allowFeature(prisma, userId, "assistant");
  return { userId, created: true };
}

function arg(argv: string[], name: string): string | undefined {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : undefined;
}

/** Returns the exit code. `argv` is the arguments after the script's name. */
export async function run(argv: string[], prisma: PrismaClient, now: Date = new Date()): Promise<number> {
  const password = arg(argv, "password");
  try {
    assertSeedAllowed(password, process.env.NODE_ENV);
  } catch (e) {
    console.error((e as Error).message);
    return 1;
  }
  const result = await seedAssistantTest(prisma, { password, now });
  console.log(result.created ? "Seeded the assistant test account." : "The assistant test account exists; assistant allowed.");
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
