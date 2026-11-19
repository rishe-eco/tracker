/**
 * The session's second half (session-rhythm build plan §5 SR5): the look-ahead
 * view, the next date, "From before" and "From the gap", planning on the shown
 * days, when and where, and Finish.
 *
 * Every write goes through `writeSession` (ownership, "This session is
 * finished.", the unique-key retry) and is refused while the look-back is
 * unfinished. The view carries no totals (§6.5): nothing here returns a count.
 * The query only reads: the client gathers for the pre-filled days itself.
 */
import type { Action, PrismaClient, Project, RhythmGap, RhythmSession, RhythmState } from "@prisma/client";
import type { Prisma } from "@prisma/client";
import { ensureOwned } from "../../graphql/auth";
import { gatheredActionKey, runActionGathering } from "../actionGathering";
import { dateKeyToDate } from "../focusPeriods";
import { type DayListItem, dayList } from "./dayList";
import { addDays, assertDateKey, freezeFirstDue, plannedDayData, plannedDayKey } from "./days";
import { DEFAULT_SPACING_DAYS, type Ctx, type Db, refuseBeforeSessionDay, writeSession } from "./session";

const TIME_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;
const PLACE_MAX = 80;
const MIN_SPACING = 2;
const MAX_SPACING = 7;

export type LookAheadBlock = "fromBefore" | "fromGap";

type ActionWithProject = Action & { project: Project | null };

export type LookAheadView = {
  sessionId: string;
  /** The stored next date, or the pre-fill (`todayKey` + the usual spacing). */
  nextDateKey: string;
  /** `todayKey` to the day before `nextDateKey`, each day as Today lists it. */
  days: Array<{ dateKey: string; items: DayListItem[] }>;
  /** Undated, fateless, not done (PD-7c). */
  noDate: ActionWithProject[];
  /** Null when the block isn't on offer (already shown in an earlier session). */
  fromBefore: ActionWithProject[] | null;
  /** Null when this session has no stored gap. */
  fromGap: ActionWithProject[] | null;
  whenTime: string | null;
  place: string | null;
};

// ── shared rules ──────────────────────────────────────────────────────────

function requireLookAheadOpen(session: RhythmSession): void {
  if (session.lookBackFinishedAt == null) throw new Error("That step isn't open yet.");
}

/** Whole days from `from` to `to`. */
function daysBetween(from: string, to: string): number {
  return Math.round((dateKeyToDate(to).getTime() - dateKeyToDate(from).getTime()) / 86_400_000);
}

function preFill(todayKey: string, state: Pick<RhythmState, "spacingDays"> | null): string {
  return addDays(todayKey, state?.spacingDays ?? DEFAULT_SPACING_DAYS);
}

/**
 * The next date shown: the stored one, else the pre-fill. A stored date that
 * a continue on a later day has left under today + 2 is stale (J4.11: the
 * limits count from the day the session is continued), so it reads as the
 * pre-fill too.
 */
function effectiveNext(session: RhythmSession, state: RhythmState | null, todayKey: string): string {
  const stored = session.nextDateKey;
  return stored != null && stored >= addDays(todayKey, MIN_SPACING) ? stored : preFill(todayKey, state);
}

const byPlannedThenCreated = (a: Action, b: Action): number => {
  const ka = plannedDayKey(a) ?? "￿";
  const kb = plannedDayKey(b) ?? "￿";
  if (ka !== kb) return ka < kb ? -1 : 1;
  return a.createdAt.getTime() - b.createdAt.getTime();
};

// ── the blocks ────────────────────────────────────────────────────────────

/** AC-51: offered while no session has shown it, or while this one did. */
async function fromBeforeItems(
  db: Db | PrismaClient,
  session: RhythmSession,
  state: RhythmState | null
): Promise<ActionWithProject[] | null> {
  if (!state) return null;
  if (state.fromBeforeShownSessionId != null && state.fromBeforeShownSessionId !== session.id) return null;
  const open = await db.action.findMany({
    where: { userId: session.userId, actionFate: null, done: false },
    include: { project: true },
  });
  return open
    .filter((a) => {
      const key = plannedDayKey(a);
      return key != null && key < state.switchDateKey;
    })
    .sort(byPlannedThenCreated);
}

/** AC-67: the gap's stored items that are still fateless and not done. */
async function fromGapItems(db: Db | PrismaClient, session: RhythmSession): Promise<ActionWithProject[] | null> {
  const gap: RhythmGap | null = await db.rhythmGap.findUnique({ where: { sessionId: session.id } });
  if (!gap) return null;
  let ids: string[] = [];
  try {
    ids = (JSON.parse(gap.plannedItems) as Array<{ id: string }>).map((i) => i.id);
  } catch {
    ids = [];
  }
  if (ids.length === 0) return [];
  const rows = await db.action.findMany({
    where: { id: { in: ids }, userId: session.userId, actionFate: null, done: false },
    include: { project: true },
  });
  return rows.sort(byPlannedThenCreated);
}

async function blockItems(db: Db | PrismaClient, session: RhythmSession, block: LookAheadBlock): Promise<ActionWithProject[]> {
  if (block === "fromGap") return (await fromGapItems(db, session)) ?? [];
  const state = await db.rhythmState.findUnique({ where: { userId: session.userId } });
  return (await fromBeforeItems(db, session, state)) ?? [];
}

// ── the view ──────────────────────────────────────────────────────────────

/** Reads the look-ahead. Writes nothing. */
export async function rhythmLookAhead(
  prisma: PrismaClient,
  ctx: Ctx,
  sessionId: string,
  todayKey: string
): Promise<LookAheadView> {
  assertDateKey(todayKey);
  const session = await prisma.rhythmSession.findUnique({ where: { id: sessionId } });
  ensureOwned(session, ctx);
  requireLookAheadOpen(session);
  refuseBeforeSessionDay(session, todayKey);
  const userId = ctx.user.id;

  const state = await prisma.rhythmState.findUnique({ where: { userId } });
  const nextDateKey = effectiveNext(session, state, todayKey);

  const days: LookAheadView["days"] = [];
  for (let k = todayKey; k < nextDateKey; k = addDays(k, 1)) {
    days.push({ dateKey: k, items: await dayList(prisma, userId, k) });
  }

  const undated = await prisma.action.findMany({
    where: { userId, actionFate: null, done: false },
    include: { project: true },
  });
  const noDate = undated.filter((a) => plannedDayKey(a) == null).sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());

  return {
    sessionId,
    nextDateKey,
    days,
    noDate,
    fromBefore: await fromBeforeItems(prisma, session, state),
    fromGap: await fromGapItems(prisma, session),
    whenTime: session.whenTime,
    place: session.place,
  };
}

// ── the next date ─────────────────────────────────────────────────────────

/**
 * Stores the next date (AC-40: today + 2 to today + 7) and gathers recurring
 * items up to the day before it (AC-41). Gathering runs AFTER the write
 * commits, never inside it: it takes its own lock and writes through `prisma`,
 * which would wait on the transaction's SQLite write lock. It runs on every
 * call, so a retry after a failed gather still gathers; it skips days already
 * gathered.
 */
export async function setNextDate(
  prisma: PrismaClient,
  ctx: Ctx,
  sessionId: string,
  todayKey: string,
  dateKey: string
): Promise<boolean> {
  assertDateKey(todayKey);
  assertDateKey(dateKey);
  await writeSession(prisma, ctx, sessionId, async (tx, session) => {
    requireLookAheadOpen(session);
    refuseBeforeSessionDay(session, todayKey);
    if (dateKey < addDays(todayKey, MIN_SPACING) || dateKey > addDays(todayKey, MAX_SPACING)) {
      throw new Error("The next session must be 2 to 7 days from today.");
    }
    await tx.rhythmSession.update({ where: { id: sessionId }, data: { nextDateKey: dateKey } });
  });
  await runActionGathering(prisma, ctx.user.id, {
    todayDateKey: todayKey,
    endDateKey: addDays(dateKey, -1),
    skipCompletedDates: true,
  });
  return true;
}

// ── the blocks' writes ────────────────────────────────────────────────────

/** PD-14: the block was rendered. `fromBefore` marks it only while no session has; `fromGap` only once. */
export async function markShown(prisma: PrismaClient, ctx: Ctx, sessionId: string, block: LookAheadBlock): Promise<boolean> {
  return writeSession(prisma, ctx, sessionId, async (tx, session) => {
    requireLookAheadOpen(session);
    if (block === "fromBefore") {
      await tx.rhythmState.updateMany({
        where: { userId: ctx.user.id, fromBeforeShownSessionId: null },
        data: { fromBeforeShownSessionId: session.id },
      });
    } else {
      await tx.rhythmGap.updateMany({ where: { sessionId: session.id, shownAt: null }, data: { shownAt: new Date() } });
    }
    return true;
  });
}

/** Every id must be the caller's. Returns the rows. */
async function ownedActions(tx: Db, ctx: Ctx, ids: string[]): Promise<Action[]> {
  const unique = [...new Set(ids)];
  const rows = await tx.action.findMany({ where: { id: { in: unique } } });
  const byId = new Map(rows.map((a) => [a.id, a]));
  for (const id of unique) ensureOwned(byId.get(id) ?? null, ctx);
  return unique.map((id) => byId.get(id)!);
}

/**
 * "Let them all go" (AC-51, AC-67): `PassedArchived` on those of `actionIds`
 * that the block holds right now; `undo` sets fate none on those that are
 * `PassedArchived`.
 */
export async function letAllGo(
  prisma: PrismaClient,
  ctx: Ctx,
  sessionId: string,
  block: LookAheadBlock,
  actionIds: string[],
  undo: boolean
): Promise<boolean> {
  return writeSession(prisma, ctx, sessionId, async (tx, session) => {
    requireLookAheadOpen(session);
    const owned = await ownedActions(tx, ctx, actionIds);
    if (undo) {
      const ids = owned.filter((a) => a.actionFate === "PassedArchived").map((a) => a.id);
      await tx.action.updateMany({ where: { id: { in: ids }, userId: ctx.user.id }, data: { actionFate: null } });
    } else {
      const inBlock = new Set((await blockItems(tx, session, block)).map((a) => a.id));
      const ids = owned.filter((a) => inBlock.has(a.id)).map((a) => a.id);
      await tx.action.updateMany({
        where: { id: { in: ids }, userId: ctx.user.id },
        data: { actionFate: "PassedArchived" },
      });
    }
    return true;
  });
}

// ── planning ──────────────────────────────────────────────────────────────

/**
 * Places an action on a day (a shown day, or a later one), or on no day, and
 * sets or clears its time (AC-43, AC-44). The move is `answerItem`'s: through
 * `plannedDayData`, the first-due freeze, and a legacy gathered row's key. A
 * time omitted is left; null clears it; an item sent to no day keeps its time.
 */
export async function planItem(
  prisma: PrismaClient,
  ctx: Ctx,
  args: { sessionId: string; actionId: string; dateKey: string | null; startTimeOfDay?: string | null; todayKey: string }
): Promise<boolean> {
  const { sessionId, actionId, todayKey } = args;
  const dateKey = args.dateKey ?? null;
  assertDateKey(todayKey);
  if (dateKey != null) assertDateKey(dateKey);
  if (args.startTimeOfDay != null && !TIME_REGEX.test(args.startTimeOfDay)) throw new Error("Time must be HH:mm");

  return writeSession(prisma, ctx, sessionId, async (tx, session) => {
    requireLookAheadOpen(session);
    refuseBeforeSessionDay(session, todayKey);
    const action = await tx.action.findUnique({ where: { id: actionId } });
    ensureOwned(action, ctx);
    if (dateKey != null && dateKey < todayKey) throw new Error("That day isn't one of the days being planned.");

    const data: Prisma.ActionUpdateInput = {
      ...plannedDayData(action, dateKey),
      firstDueKey: freezeFirstDue(action) ?? dateKey,
      ...(action.isGathered && action.gatherKey == null && { gatherKey: gatheredActionKey(action) }),
    };
    if (args.startTimeOfDay !== undefined) data.startTimeOfDay = args.startTimeOfDay;
    await tx.action.update({ where: { id: actionId }, data });
    return true;
  });
}

/** Remove (`PassedArchived`) or its undo (back to none, only from `PassedArchived`) (AC-43). */
export async function removeItem(
  prisma: PrismaClient,
  ctx: Ctx,
  sessionId: string,
  actionId: string,
  removed: boolean
): Promise<boolean> {
  return writeSession(prisma, ctx, sessionId, async (tx, session) => {
    requireLookAheadOpen(session);
    const action = await tx.action.findUnique({ where: { id: actionId } });
    ensureOwned(action, ctx);
    if (removed) {
      await tx.action.update({ where: { id: actionId }, data: { actionFate: "PassedArchived" } });
    } else if (action.actionFate === "PassedArchived") {
      await tx.action.update({ where: { id: actionId }, data: { actionFate: null } });
    }
    return true;
  });
}

// ── the last steps ────────────────────────────────────────────────────────

/** Ends the look-ahead step; stores the shown next date when none (or only a stale one) is stored. */
export async function completeLookAhead(prisma: PrismaClient, ctx: Ctx, sessionId: string, todayKey: string): Promise<boolean> {
  assertDateKey(todayKey);
  return writeSession(prisma, ctx, sessionId, async (tx, session) => {
    requireLookAheadOpen(session);
    refuseBeforeSessionDay(session, todayKey);
    const state = await tx.rhythmState.findUnique({ where: { userId: ctx.user.id } });
    await tx.rhythmSession.update({
      where: { id: sessionId },
      data: {
        nextDateKey: effectiveNext(session, state, todayKey),
        lookAheadDoneAt: session.lookAheadDoneAt ?? new Date(),
      },
    });
    return true;
  });
}

/** AC-46: an optional time and an optional place (trimmed, at most 80). Null clears. */
export async function setWhenWhere(
  prisma: PrismaClient,
  ctx: Ctx,
  sessionId: string,
  whenTime: string | null,
  place: string | null
): Promise<boolean> {
  if (whenTime != null && !TIME_REGEX.test(whenTime)) throw new Error("Time must be HH:mm");
  const trimmed = place == null ? "" : place.trim();
  if (trimmed.length > PLACE_MAX) throw new Error("A place can be at most 80 characters.");
  return writeSession(prisma, ctx, sessionId, async (tx, session) => {
    requireLookAheadOpen(session);
    if (session.lookAheadDoneAt == null) throw new Error("That step isn't open yet.");
    await tx.rhythmSession.update({
      where: { id: sessionId },
      data: { whenTime: whenTime ?? null, place: trimmed === "" ? null : trimmed },
    });
    return true;
  });
}

/**
 * Finish (AC-46, AC-56): completes the session, frees the one-open slot, and
 * writes the state's next due date. The state's spacing follows only when the
 * session's date to the next date is 2 to 7 days (a session continued days
 * later can be further out: then it is unchanged).
 *
 * The next date is the one the view shows on `todayKey`: a date stored by
 * `completeLookAhead` on an earlier day and left under today + 2 by a continue
 * (J4.11) reads as the pre-fill, so Finish never writes a due date in the past
 * (found at verify SR5).
 */
export async function finishSession(prisma: PrismaClient, ctx: Ctx, sessionId: string, todayKey: string): Promise<boolean> {
  assertDateKey(todayKey);
  return writeSession(prisma, ctx, sessionId, async (tx, session) => {
    requireLookAheadOpen(session);
    if (session.lookAheadDoneAt == null) throw new Error("That step isn't open yet.");
    refuseBeforeSessionDay(session, todayKey);
    const state = await tx.rhythmState.findUnique({ where: { userId: ctx.user.id } });
    const nextDateKey = effectiveNext(session, state, todayKey);
    const spacing = daysBetween(session.dateKey, nextDateKey);
    const keepsSpacing = spacing >= MIN_SPACING && spacing <= MAX_SPACING;
    await tx.rhythmSession.update({
      where: { id: sessionId },
      data: { nextDateKey, completedAt: new Date(), openForUserId: null },
    });
    await tx.rhythmState.upsert({
      where: { userId: ctx.user.id },
      create: {
        userId: ctx.user.id,
        switchDateKey: session.dateKey,
        spacingDays: keepsSpacing ? spacing : DEFAULT_SPACING_DAYS,
        nextDueKey: nextDateKey,
      },
      update: { nextDueKey: nextDateKey, ...(keepsSpacing && { spacingDays: spacing }) },
    });
    return true;
  });
}
