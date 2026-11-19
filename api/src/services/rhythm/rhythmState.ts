import type { PrismaClient } from "@prisma/client";
import { assertDateKey } from "./days";

export type RhythmStatusState = "first" | "next" | "dueToday" | "wasDue" | "inProgress";

export type RhythmStatus = {
  state: RhythmStatusState;
  switchDateKey: string;
  spacingDays: number;
  nextDueKey: string | null;
  inProgressSessionId: string | null;
};

const DEFAULT_SPACING_DAYS = 3;

/**
 * Creates this user's rhythm state on their first visit, and only then (spec
 * §1.2, AC-1): the switch date is `todayKey`, spacing starts at 3. Idempotent —
 * a second call for a user who already has one is a no-op and never moves the
 * switch date (SR0's trap). Returns the status right after, so callers that
 * need both get one round trip.
 *
 * Not called from the client in SR0 (the trap above) — SR2 is what reaches
 * this from a page load, once the switch is allowed to happen.
 */
export async function ensureRhythm(prisma: PrismaClient, userId: string, todayKey: string): Promise<RhythmStatus> {
  assertDateKey(todayKey);
  // SR2 found this: a find-then-create isn't atomic, and StrictMode's double
  // mount effect (the card's own trap) calls this twice at once from a page
  // load — the second `create` then throws a unique-constraint error on
  // `userId`, which this had no `catch` for. `upsert` with a no-op `update`
  // is the database's own idempotency, never racing with itself; `update: {}`
  // never moves the switch date, so the trap's rule still holds.
  await prisma.rhythmState.upsert({
    where: { userId },
    create: { userId, switchDateKey: todayKey, spacingDays: DEFAULT_SPACING_DAYS },
    update: {},
  });
  return rhythmStatus(prisma, userId, todayKey);
}

/**
 * The session line's state (spec §4.1) and the dates it needs. Five forms:
 * `first` (just switched, no session ever completed and none open), `next`
 * (a due date lies ahead), `dueToday`, `wasDue` (past the due date), and
 * `inProgress` (an open session exists, regardless of the due date). No
 * screen reads this in SR0 — it only has to be testable (SR0's card, decision
 * 1) — but the five-way read belongs in one place so SR2 doesn't re-derive it.
 */
export async function rhythmStatus(prisma: PrismaClient, userId: string, todayKey: string): Promise<RhythmStatus> {
  assertDateKey(todayKey);
  const [state, openSession] = await Promise.all([
    prisma.rhythmState.findUnique({ where: { userId } }),
    prisma.rhythmSession.findFirst({ where: { userId, openForUserId: userId } }),
  ]);

  // No rhythm state yet: ensureRhythm hasn't run for this user. Read as "first"
  // with today standing in for the switch date — there is nothing stored to
  // disagree with yet, and no caller should reach this before SR2 exists.
  const switchDateKey = state?.switchDateKey ?? todayKey;
  const spacingDays = state?.spacingDays ?? DEFAULT_SPACING_DAYS;
  const nextDueKey = state?.nextDueKey ?? null;

  if (openSession) {
    return { state: "inProgress", switchDateKey, spacingDays, nextDueKey, inProgressSessionId: openSession.id };
  }
  if (nextDueKey == null) {
    return { state: "first", switchDateKey, spacingDays, nextDueKey, inProgressSessionId: null };
  }
  if (nextDueKey === todayKey) {
    return { state: "dueToday", switchDateKey, spacingDays, nextDueKey, inProgressSessionId: null };
  }
  if (nextDueKey < todayKey) {
    return { state: "wasDue", switchDateKey, spacingDays, nextDueKey, inProgressSessionId: null };
  }
  return { state: "next", switchDateKey, spacingDays, nextDueKey, inProgressSessionId: null };
}
