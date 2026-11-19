/**
 * The session's API (session-rhythm build plan §5 SR4): starting and
 * continuing a session, the look-back's fixed range and its items, answers
 * with follow-ups, Confirm these, Skip the rest, "Don't ask", the gap block.
 *
 * Every write is one interactive transaction under `withUserLock`, with the
 * unique-key retry OUTSIDE it (a unique-key error aborts a SQLite
 * transaction: catch it after, then read the winner's row). The view carries
 * no totals (§6.5): nothing here returns a count.
 */
import { Prisma } from "@prisma/client";
import type { Action, DayRecord, PrismaClient, RhythmSession } from "@prisma/client";
import { ensureOwned } from "../../graphql/auth";
import { gatheredActionKey } from "../actionGathering";
import { dateKeyToDate } from "../focusPeriods";
import { withUserLock } from "../userLock";
import { addDays, assertDateKey, freezeFirstDue, plannedDayData, plannedDayKey } from "./days";

export type Db = Prisma.TransactionClient;
type Answer = "happened" | "partly" | "didntHappen" | "noLongerMatters";
type FollowUp = "moved" | "setAside" | "letGo";
type GapChoiceValue = "notTracked" | "fillIn";

export const DEFAULT_SPACING_DAYS = 3;
/** The gap's stored list is capped here (D-17, §6.4). */
const GAP_ITEMS_MAX = 200;

const TX = { maxWait: 10_000, timeout: 10_000 } as const;

export type Ctx = { user: { id: string } };

// ── view ──────────────────────────────────────────────────────────────────

export type SessionItem = {
  action: Action;
  /** The stored answer, or "happened" for a crossed item still pre-filled. */
  answer: Answer | null;
  followUp: FollowUp | null;
  /** Crossed out and not yet answered: the answer shown is the pre-fill. */
  prefilled: boolean;
  crossed: boolean;
};

export type SessionView = {
  id: string;
  dateKey: string;
  step: "lookBack" | "lookAhead" | "finish";
  lookBackFromKey: string;
  lookBackToKey: string;
  gap: { fromKey: string; toKey: string } | null;
  gapChoice: GapChoiceValue | null;
  lookBackStartedAt: string | null;
  lookBackFinishedAt: string | null;
  days: Array<{ dateKey: string; items: SessionItem[] }>;
};

/** `lookBack | lookAhead | finish`, read from the stored times. */
function stepOf(s: Pick<RhythmSession, "lookBackFinishedAt" | "lookAheadDoneAt">): SessionView["step"] {
  if (s.lookBackFinishedAt == null) return "lookBack";
  if (s.lookAheadDoneAt == null) return "lookAhead";
  return "finish";
}

function keysBetween(from: string, to: string): string[] {
  const keys: string[] = [];
  for (let k = from; k <= to; k = addDays(k, 1)) keys.push(k);
  return keys;
}

/** The days the look-back shows: the range, less a gap that isn't being filled in. */
function shownDayKeys(s: RhythmSession, includeGap = false): string[] {
  const all = keysBetween(s.lookBackFromKey, s.lookBackToKey);
  if (includeGap || s.gapFromKey == null || s.gapToKey == null || s.gapChoice === "fillIn") return all;
  return all.filter((k) => k < s.gapFromKey! || k > s.gapToKey!);
}

function sortActions(a: Action, b: Action): number {
  const ta = a.startTimeOfDay ?? "￿";
  const tb = b.startTimeOfDay ?? "￿";
  if (ta !== tb) return ta < tb ? -1 : 1;
  const soA = a.sortOrder ?? Number.MAX_SAFE_INTEGER;
  const soB = b.sortOrder ?? Number.MAX_SAFE_INTEGER;
  if (soA !== soB) return soA - soB;
  return a.createdAt.getTime() - b.createdAt.getTime();
}

/**
 * The look-back's items (PD-13), computed live from the session's fixed
 * range: per day, the "ask me", fateless actions planned that day, less legacy
 * done (PD-7b) and less those answered in another session, plus every "ask me"
 * action with a record that day answered in THIS session, whatever its fate or
 * day now. A crossed, unanswered record reads as a pre-filled "happened".
 * Days with nothing are left out.
 */
async function computeDays(db: Db | PrismaClient, session: RhythmSession, includeGap = false): Promise<SessionView["days"]> {
  const keys = shownDayKeys(session, includeGap);
  if (keys.length === 0) return [];
  const first = keys[0];
  const last = keys[keys.length - 1];
  const lo = dateKeyToDate(first);
  const hi = dateKeyToDate(addDays(last, 1));
  const userId = session.userId;

  const [planned, records] = await Promise.all([
    db.action.findMany({
      where: {
        userId,
        reviewSetting: "ask",
        actionFate: null,
        OR: [
          { isGathered: false, tbd: { gte: lo, lt: hi } },
          { isGathered: true, forDate: { gte: lo, lt: hi } },
        ],
      },
    }),
    db.dayRecord.findMany({ where: { userId, dateKey: { gte: first, lte: last } } }),
  ]);

  // Legacy done: done with no answered day record anywhere (done before the switch).
  const doneIds = planned.filter((a) => a.done).map((a) => a.id);
  const answeredElsewhere = doneIds.length
    ? new Set(
        (
          await db.dayRecord.findMany({
            where: { actionId: { in: doneIds }, answer: { not: null } },
            select: { actionId: true },
          })
        ).map((r) => r.actionId)
      )
    : new Set<string>();

  const recordFor = new Map<string, DayRecord>(records.map((r) => [`${r.actionId}|${r.dateKey}`, r]));
  const ofThisSession = records.filter((r) => r.answerSessionId === session.id);
  const extraActions = ofThisSession.length
    ? await db.action.findMany({
        where: { id: { in: [...new Set(ofThisSession.map((r) => r.actionId))] }, userId, reviewSetting: "ask" },
      })
    : [];
  const extraById = new Map(extraActions.map((a) => [a.id, a]));

  const byDay = new Map<string, Map<string, Action>>();
  const add = (dateKey: string, a: Action) => {
    if (!byDay.has(dateKey)) byDay.set(dateKey, new Map());
    byDay.get(dateKey)!.set(a.id, a);
  };
  for (const a of planned) {
    const dateKey = plannedDayKey(a);
    if (dateKey == null) continue;
    if (a.done && !answeredElsewhere.has(a.id)) continue;
    const rec = recordFor.get(`${a.id}|${dateKey}`);
    if (rec?.answer != null && rec.answerSessionId !== session.id) continue;
    add(dateKey, a);
  }
  for (const r of ofThisSession) {
    const a = extraById.get(r.actionId);
    if (a) add(r.dateKey, a);
  }

  const days: SessionView["days"] = [];
  for (const dateKey of keys) {
    const actions = byDay.get(dateKey);
    if (!actions) continue;
    const items = [...actions.values()].sort(sortActions).map((action): SessionItem => {
      const rec = recordFor.get(`${action.id}|${dateKey}`);
      const crossed = rec?.crossedAt != null;
      const prefilled = crossed && rec?.answer == null;
      return {
        action,
        answer: prefilled ? "happened" : ((rec?.answer as Answer | null) ?? null),
        followUp: (rec?.followUp as FollowUp | null) ?? null,
        prefilled,
        crossed,
      };
    });
    days.push({ dateKey, items });
  }
  return days;
}

async function toView(db: Db | PrismaClient, s: RhythmSession): Promise<SessionView> {
  return {
    id: s.id,
    dateKey: s.dateKey,
    step: stepOf(s),
    lookBackFromKey: s.lookBackFromKey,
    lookBackToKey: s.lookBackToKey,
    gap: s.gapFromKey && s.gapToKey ? { fromKey: s.gapFromKey, toKey: s.gapToKey } : null,
    gapChoice: s.gapChoice as GapChoiceValue | null,
    lookBackStartedAt: s.lookBackStartedAt?.toISOString() ?? null,
    lookBackFinishedAt: s.lookBackFinishedAt?.toISOString() ?? null,
    days: await computeDays(db, s),
  };
}

/** The open session, or null. Never creates one. */
export async function rhythmSession(prisma: PrismaClient, userId: string, todayKey: string): Promise<SessionView | null> {
  assertDateKey(todayKey);
  const open = await prisma.rhythmSession.findFirst({ where: { userId, openForUserId: userId } });
  return open ? toView(prisma, open) : null;
}

// ── start ─────────────────────────────────────────────────────────────────

/**
 * Starts the session, or continues the open one (AC-28, AC-29). A new one is
 * dated `todayKey`, looks back from the last completed session's date (the
 * switch date when there is none) to yesterday, and stores that range and the
 * gap block (AC-31, AC-49). A continue keeps the range and the date, and is
 * refused on a day before the session's own (PD-8).
 */
export async function startSession(prisma: PrismaClient, ctx: Ctx, todayKey: string): Promise<SessionView> {
  assertDateKey(todayKey);
  const userId = ctx.user.id;
  for (let attempt = 0; ; attempt++) {
    try {
      const session = await withUserLock(`session:${userId}`, () =>
        prisma.$transaction(async (tx) => {
          const open = await tx.rhythmSession.findFirst({ where: { userId, openForUserId: userId } });
          if (open) {
            if (todayKey < open.dateKey) throw new Error("A session can't continue before the day it started.");
            return open;
          }
          const state = await tx.rhythmState.upsert({
            where: { userId },
            create: { userId, switchDateKey: todayKey, spacingDays: DEFAULT_SPACING_DAYS },
            update: {},
          });
          const last = await tx.rhythmSession.findFirst({
            where: { userId, completedAt: { not: null } },
            orderBy: { completedAt: "desc" },
          });
          const from = last?.dateKey ?? state.switchDateKey;
          const to = addDays(todayKey, -1);
          const gapEnd = addDays(todayKey, -state.spacingDays - 1);
          const gapTo = gapEnd < to ? gapEnd : to;
          const hasGap = from <= gapTo;
          return tx.rhythmSession.create({
            data: {
              userId,
              openForUserId: userId,
              dateKey: todayKey,
              lookBackFromKey: from,
              lookBackToKey: to,
              gapFromKey: hasGap ? from : null,
              gapToKey: hasGap ? gapTo : null,
              lookBackStartedAt: new Date(),
            },
          });
        }, TX)
      );
      return await toView(prisma, session);
    } catch (err) {
      const uniqueRace = err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";
      if (!uniqueRace || attempt >= 2) throw err;
    }
  }
}

// ── shared write wrapper ──────────────────────────────────────────────────

/** One transaction under the user's session lock, retried outside on a unique-key race. */
export async function writeSession<T>(
  prisma: PrismaClient,
  ctx: Ctx,
  sessionId: string,
  fn: (tx: Db, session: RhythmSession) => Promise<T>
): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await withUserLock(`session:${ctx.user.id}`, () =>
        prisma.$transaction(async (tx) => {
          const session = await tx.rhythmSession.findUnique({ where: { id: sessionId } });
          ensureOwned(session, ctx);
          if (session.completedAt != null) throw new Error("This session is finished.");
          return fn(tx, session);
        }, TX)
      );
    } catch (err) {
      const uniqueRace = err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";
      if (!uniqueRace || attempt >= 2) throw err;
    }
  }
}

/**
 * PD-8: a write whose `todayKey` is before the session's own date is a
 * continue on an earlier day, refused as `startSession` refuses it. Without it
 * a move could land on a day of the look-back and list the action twice.
 */
export function refuseBeforeSessionDay(session: RhythmSession, todayKey: string): void {
  if (todayKey < session.dateKey) throw new Error("A session can't continue before the day it started.");
}

// ── answers ───────────────────────────────────────────────────────────────

/** What a follow-up is allowed to follow (card decision 4). */
const FOLLOW_UPS: Record<Answer, FollowUp[]> = {
  happened: [],
  partly: ["moved"],
  didntHappen: ["moved", "setAside", "letGo"],
  noLongerMatters: [],
};

/** The fate an answer (with its follow-up) sets, if any. */
function fateOf(answer: Answer, followUp: FollowUp | null): "Backlog" | "PassedArchived" | null {
  if (answer === "noLongerMatters") return "PassedArchived";
  if (answer === "didntHappen" && followUp === "setAside") return "Backlog";
  if (answer === "didntHappen" && followUp === "letGo") return "PassedArchived";
  return null;
}

/**
 * Stores one answer for one action on one day, with its follow-up (AC-33 to
 * AC-36, AC-65, AC-66). Changing an answer first undoes the old one's fate
 * (restoring `priorFate`, only while the action still holds the fate that
 * answer set); a move stays. `done` is true exactly when some record says
 * happened.
 */
export async function answerItem(
  prisma: PrismaClient,
  ctx: Ctx,
  args: {
    sessionId: string;
    actionId: string;
    dateKey: string;
    answer: Answer;
    followUp?: FollowUp | null;
    moveToKey?: string | null;
    todayKey: string;
  }
): Promise<boolean> {
  const { sessionId, actionId, dateKey, answer, todayKey } = args;
  const followUp = args.followUp ?? null;
  const moveToKey = args.moveToKey ?? null;
  assertDateKey(dateKey);
  assertDateKey(todayKey);
  if (moveToKey != null) assertDateKey(moveToKey);
  if (followUp != null && !FOLLOW_UPS[answer].includes(followUp)) {
    throw new Error("That follow-up doesn't fit that answer.");
  }
  if ((followUp === "moved") !== (moveToKey != null)) {
    throw new Error("That follow-up doesn't fit that answer.");
  }

  return writeSession(prisma, ctx, sessionId, async (tx, session) => {
    refuseBeforeSessionDay(session, todayKey);
    const action = await tx.action.findUnique({ where: { id: actionId } });
    ensureOwned(action, ctx);
    // A day outside the days being shown, or an action not asked about there.
    const days = await computeDays(tx, session);
    const day = days.find((d) => d.dateKey === dateKey);
    if (!day || !day.items.some((i) => i.action.id === actionId)) throw new Error("Not found");

    if (followUp === "moved") {
      const state = await tx.rhythmState.findUnique({ where: { userId: ctx.user.id } });
      const spacing = state?.spacingDays ?? DEFAULT_SPACING_DAYS;
      if (moveToKey! < todayKey || moveToKey! > addDays(todayKey, spacing - 1)) {
        throw new Error("That day isn't one of the days being planned.");
      }
    }

    const record = await tx.dayRecord.findUnique({ where: { actionId_dateKey: { actionId, dateKey } } });

    // 1. Undo the old answer's fate (AC-66).
    let fate = action.actionFate;
    const oldFate = record?.answer ? fateOf(record.answer as Answer, (record.followUp as FollowUp | null) ?? null) : null;
    if (oldFate && fate === oldFate) fate = record!.priorFate;

    // 2. Apply the new answer's fate, remembering what it replaces.
    const newFate = fateOf(answer, followUp);
    const priorFate = newFate ? fate : null;
    if (newFate) fate = newFate;

    // 3. `done`: true exactly when some record says happened (AC-36).
    const otherHappened = await tx.dayRecord.count({
      where: { actionId, answer: "happened", NOT: { dateKey } },
    });
    const done = answer === "happened" || otherHappened > 0;

    // 4. A move goes through the shared day rules, as crossing does.
    const data: Prisma.ActionUpdateInput = { actionFate: fate, done };
    if (followUp === "moved") {
      Object.assign(data, plannedDayData(action, moveToKey), {
        firstDueKey: freezeFirstDue(action) ?? moveToKey,
        // Freeze a legacy gathered row's identity before it moves (PD-3).
        ...(action.isGathered && action.gatherKey == null && { gatherKey: gatheredActionKey(action) }),
      });
    }
    await tx.action.update({ where: { id: actionId }, data });

    const now = new Date();
    await tx.dayRecord.upsert({
      where: { actionId_dateKey: { actionId, dateKey } },
      create: {
        actionId,
        userId: ctx.user.id,
        dateKey,
        answer,
        answeredAt: now,
        answerSessionId: sessionId,
        followUp,
        priorFate,
      },
      update: { answer, answeredAt: now, answerSessionId: sessionId, followUp, priorFate },
    });
    return true;
  });
}

/** Records "happened" on every pre-filled item still unanswered (AC-32, AC-38). */
async function recordPrefilled(tx: Db, session: RhythmSession): Promise<void> {
  const days = await computeDays(tx, session);
  const now = new Date();
  for (const day of days) {
    for (const item of day.items) {
      if (!item.prefilled) continue;
      await tx.dayRecord.update({
        where: { actionId_dateKey: { actionId: item.action.id, dateKey: day.dateKey } },
        data: { answer: "happened", answeredAt: now, answerSessionId: session.id, followUp: null, priorFate: null },
      });
      await tx.action.update({ where: { id: item.action.id }, data: { done: true } });
    }
  }
}

/** "Confirm these": every pre-filled item recorded happened (AC-32). */
export async function confirmCrossed(prisma: PrismaClient, ctx: Ctx, sessionId: string): Promise<boolean> {
  return writeSession(prisma, ctx, sessionId, async (tx, session) => {
    await recordPrefilled(tx, session);
    return true;
  });
}

/**
 * Completes the look-back step (AC-38, AC-39): the remaining pre-filled items
 * recorded happened, the finish time set once; the rest stay unanswered.
 */
export async function completeLookBack(prisma: PrismaClient, ctx: Ctx, sessionId: string): Promise<boolean> {
  return writeSession(prisma, ctx, sessionId, async (tx, session) => {
    await recordPrefilled(tx, session);
    if (session.lookBackFinishedAt == null) {
      await tx.rhythmSession.update({ where: { id: session.id }, data: { lookBackFinishedAt: new Date() } });
    }
    return true;
  });
}

// ── don't ask ─────────────────────────────────────────────────────────────

/**
 * "Don't ask about this" (AC-37): the action, and for a gathered one its
 * source and every occurrence of it planned after `todayKey`. `on: false` is
 * the undo: it sets `ask` on the same rows that are `dontAsk`.
 */
export async function setDontAsk(
  prisma: PrismaClient,
  ctx: Ctx,
  sessionId: string,
  actionId: string,
  on: boolean,
  todayKey: string
): Promise<boolean> {
  assertDateKey(todayKey);
  return writeSession(prisma, ctx, sessionId, async (tx, session) => {
    refuseBeforeSessionDay(session, todayKey);
    const action = await tx.action.findUnique({ where: { id: actionId } });
    ensureOwned(action, ctx);
    const from: "ask" | "dontAsk" = on ? "ask" : "dontAsk";
    const to: "ask" | "dontAsk" = on ? "dontAsk" : "ask";
    const userId = ctx.user.id;

    await tx.action.updateMany({ where: { id: actionId, userId, reviewSetting: from }, data: { reviewSetting: to } });
    if (action.isGathered && action.sourceId != null) {
      if (action.sourceType === "interval") {
        await tx.interval.updateMany({ where: { id: action.sourceId, userId, reviewSetting: from }, data: { reviewSetting: to } });
      } else if (action.sourceType === "routine") {
        await tx.routine.updateMany({ where: { id: action.sourceId, userId, reviewSetting: from }, data: { reviewSetting: to } });
      }
      await tx.action.updateMany({
        where: {
          userId,
          isGathered: true,
          sourceType: action.sourceType,
          sourceId: action.sourceId,
          reviewSetting: from,
          forDate: { gte: dateKeyToDate(addDays(todayKey, 1)) },
        },
        data: { reviewSetting: to },
      });
    }
    return true;
  });
}

// ── the gap ───────────────────────────────────────────────────────────────

/**
 * The gap block's choice (AC-49, AC-50, AC-57). `notTracked` stores the gap
 * with its dates, this session, and the "ask me" items planned on its first
 * day (id and title, at most 200, in day order), and removes the days from the
 * look-back; `fillIn` or null deletes the gap and (for fill-in) opens the days.
 */
export async function setGapChoice(
  prisma: PrismaClient,
  ctx: Ctx,
  sessionId: string,
  choice: GapChoiceValue | null
): Promise<boolean> {
  return writeSession(prisma, ctx, sessionId, async (tx, session) => {
    if (choice != null && (session.gapFromKey == null || session.gapToKey == null)) throw new Error("Not found");
    await tx.rhythmGap.deleteMany({ where: { sessionId } });
    if (choice === "notTracked") {
      const firstDay = (await computeDays(tx, session, true)).find((d) => d.dateKey === session.gapFromKey);
      const plannedItems = (firstDay?.items ?? [])
        .slice(0, GAP_ITEMS_MAX)
        .map((i) => ({ id: i.action.id, title: i.action.title }));
      await tx.rhythmGap.create({
        data: {
          sessionId,
          userId: ctx.user.id,
          fromKey: session.gapFromKey!,
          toKey: session.gapToKey!,
          plannedItems: JSON.stringify(plannedItems),
        },
      });
    }
    await tx.rhythmSession.update({ where: { id: sessionId }, data: { gapChoice: choice } });
    return true;
  });
}
