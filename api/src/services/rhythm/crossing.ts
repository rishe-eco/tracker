/**
 * Crossing out (session-rhythm build plan §5 SR1's Logic): the one gesture
 * that marks an action handled for today, on the project page, the actions
 * list, Focus and Today alike. Never touches `Action.done` — that moves only
 * through the look-back's `answerItem` (SR4, §6 "The `done` invariant").
 */
import type { Action, PrismaClient } from "@prisma/client";
import { ensureOwned } from "../../graphql/auth";
import { assertDateKey, freezeFirstDue, plannedDayData, plannedDayKey } from "./days";

export type CrossResult = {
  action: Action;
  /** True only when the crossing changed the planned day (AC-19) — drives W14's toast. */
  moved: boolean;
};

/**
 * Crosses or uncrosses `actionId` for `todayKey`.
 *
 * Cross: if the action isn't already planned on `todayKey` (past, future or
 * no date), its `firstDueKey` is frozen and it moves to today (PD-7a,
 * AC-54), noted on the day record as `crossMoved`/`movedFromKey` (null = had
 * no date). The day record for `todayKey` is upserted with `crossedAt`.
 *
 * Uncross: clears `crossedAt`; if the crossing had moved the action and the
 * record is still `todayKey`'s, restores the day (or no date) it moved from
 * (AC-18). The record is deleted once it holds no look-back answer — the
 * only case this stage ever produces — otherwise its crossing fields are
 * cleared and the row (and its answer) stays.
 *
 * Refuses a "just to know" or fated action regardless of direction (PD-19):
 * the control is never shown on such a row, so only a crafted call reaches
 * this. A stranger's or missing action answers `Not found` (convention 1).
 */
export async function setCrossed(
  prisma: PrismaClient,
  ctx: { user: { id: string } },
  actionId: string,
  todayKey: string,
  crossed: boolean
): Promise<CrossResult> {
  assertDateKey(todayKey);
  const action = await prisma.action.findUnique({ where: { id: actionId } });
  ensureOwned(action, ctx);

  if (action.reviewSetting === "justToKnow") {
    throw new Error(`A "just to know" item can't be crossed out.`);
  }
  if (action.actionFate != null) {
    throw new Error("That item is set aside.");
  }

  return crossed ? crossOut(prisma, action, todayKey) : uncross(prisma, action, todayKey);
}

async function crossOut(prisma: PrismaClient, action: Action, todayKey: string): Promise<CrossResult> {
  const currentKey = plannedDayKey(action);
  const moved = currentKey !== todayKey;
  let updated = action;
  if (moved) {
    const frozenFirstDueKey = freezeFirstDue(action);
    updated = await prisma.action.update({
      where: { id: action.id },
      data: {
        ...plannedDayData(action, todayKey),
        firstDueKey: frozenFirstDueKey ?? todayKey,
      },
    });
  }
  await prisma.dayRecord.upsert({
    where: { actionId_dateKey: { actionId: action.id, dateKey: todayKey } },
    create: {
      actionId: action.id,
      userId: action.userId,
      dateKey: todayKey,
      crossedAt: new Date(),
      crossMoved: moved,
      movedFromKey: moved ? currentKey : null,
    },
    // A re-cross of an action already on today (moved=false — e.g. two rapid
    // clicks sharing one stale `crossed` closure) must not erase the provenance
    // an earlier move today recorded, or the matching uncross can't restore the
    // original day (AC-18). Only a move writes crossMoved/movedFromKey.
    update: moved
      ? { crossedAt: new Date(), crossMoved: true, movedFromKey: currentKey }
      : { crossedAt: new Date() },
  });
  return { action: updated, moved };
}

async function uncross(prisma: PrismaClient, action: Action, todayKey: string): Promise<CrossResult> {
  const record = await prisma.dayRecord.findUnique({
    where: { actionId_dateKey: { actionId: action.id, dateKey: todayKey } },
  });
  // An open crossing from an earlier day (crossedAt set, no look-back answer)
  // keeps `crossedPending` true; clear it too, without restoring any date, or
  // the control stays dead on every later day.
  await prisma.dayRecord.deleteMany({
    where: { actionId: action.id, dateKey: { not: todayKey }, crossedAt: { not: null }, answer: null },
  });
  if (!record) return { action, moved: false };

  let updated = action;
  // Restore only if the item is still where the crossing put it: moved again
  // since (a drag, a re-date), the old day would undo that later choice.
  if (record.crossMoved && plannedDayKey(action) === todayKey) {
    updated = await prisma.action.update({
      where: { id: action.id },
      data: plannedDayData(action, record.movedFromKey),
    });
  }
  if (record.answer == null) {
    await prisma.dayRecord.delete({ where: { id: record.id } });
  } else {
    await prisma.dayRecord.update({
      where: { id: record.id },
      data: { crossedAt: null, crossMoved: false, movedFromKey: null },
    });
  }
  return { action: updated, moved: false };
}

/**
 * Attaches `crossedPending` to every action in `actions`, in one query
 * rather than one per row (AC-75; the Focus and project queries). A plain
 * object property, read back by `Action.crossedPending`'s type resolver —
 * the same pattern `tags` and the other batched fields use.
 */
export async function attachCrossedPending(
  prisma: PrismaClient,
  actions: Array<{ id: string; done: boolean; crossedPending?: boolean }>
): Promise<void> {
  if (actions.length === 0) return;
  const records = await prisma.dayRecord.findMany({
    where: { actionId: { in: actions.map((a) => a.id) }, crossedAt: { not: null }, answer: null },
    select: { actionId: true },
  });
  const pendingIds = new Set(records.map((r) => r.actionId));
  for (const action of actions) {
    action.crossedPending = !action.done && pendingIds.has(action.id);
  }
}
