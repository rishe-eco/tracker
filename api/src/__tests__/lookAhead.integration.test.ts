import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma, clearDb, createTestUser, makeCtx } from "../test/helpers";
import { completeLookBack, setGapChoice, startSession } from "../services/rhythm/session";
import {
  completeLookAhead,
  finishSession,
  letAllGo,
  markShown,
  planItem,
  removeItem,
  rhythmLookAhead,
  setNextDate,
  setWhenWhere,
} from "../services/rhythm/lookAhead";
import { orderDay } from "../services/rhythm/dayList";
import { runActionGathering } from "../services/actionGathering";
import { rhythmStatus } from "../services/rhythm/rhythmState";
import { queryResolvers } from "../graphql/resolvers/query";
import { mutationResolvers } from "../graphql/resolvers/mutations";

// T0 = 2026-12-01: every key below is T0 plus an offset, never today's date.
const T0 = "2026-12-01";
const d = (n: number) => {
  const x = new Date(T0 + "T12:00:00.000Z");
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
};
const at = (key: string) => new Date(key + "T00:00:00.000Z");

const NOT_OPEN = "That step isn't open yet.";
const FINISHED = "This session is finished.";

beforeEach(async () => {
  await clearDb();
});
afterAll(async () => {
  await prisma.$disconnect();
});

async function setup(switchDateKey = T0, spacingDays = 3) {
  const user = await createTestUser();
  await prisma.rhythmState.create({ data: { userId: user.id, switchDateKey, spacingDays } });
  return { user, ctx: makeCtx(user) };
}

/** A session started on `day` with its look-back finished: the look-ahead is open. */
async function lookAheadOpen(ctx: ReturnType<typeof makeCtx>, day = d(0)) {
  const s = await startSession(prisma, ctx, day);
  await completeLookBack(prisma, ctx, s.id);
  return s;
}

function makeAction(userId: string, planned: string | null, extra: Record<string, unknown> = {}) {
  return prisma.action.create({
    data: { title: "Action", userId, ...(planned ? { tbd: at(planned) } : {}), ...extra },
  });
}

const reload = (id: string) => prisma.action.findUniqueOrThrow({ where: { id } });
const reloadSession = (id: string) => prisma.rhythmSession.findUniqueOrThrow({ where: { id } });
const idsOf = (list: Array<{ id: string }> | null) => (list ?? []).map((a) => a.id).sort();

describe("the next date: pre-fill and limits (AC-40, J5.4)", () => {
  it("pre-fills today plus the usual spacing, and shows the days up to it", async () => {
    const { ctx } = await setup(d(0), 3);
    const s = await lookAheadOpen(ctx);
    const view = await rhythmLookAhead(prisma, ctx, s.id, d(0));
    expect(view.nextDateKey).toBe(d(3));
    expect(view.days.map((x) => x.dateKey)).toEqual([d(0), d(1), d(2)]);
  });

  it("pre-fills from a spacing of 2", async () => {
    const { ctx } = await setup(d(0), 2);
    const s = await lookAheadOpen(ctx);
    const view = await rhythmLookAhead(prisma, ctx, s.id, d(0));
    expect(view.nextDateKey).toBe(d(2));
    expect(view.days.map((x) => x.dateKey)).toEqual([d(0), d(1)]);
  });

  it("a stored date wins over the pre-fill, and changes the days shown", async () => {
    const { ctx } = await setup(d(0), 3);
    const s = await lookAheadOpen(ctx);
    await setNextDate(prisma, ctx, s.id, d(0), d(5));
    const view = await rhythmLookAhead(prisma, ctx, s.id, d(0));
    expect(view.nextDateKey).toBe(d(5));
    expect(view.days).toHaveLength(5);
  });

  it("accepts today+2 to today+7 and refuses today+1, today+8 and today+9 with the exact words", async () => {
    const { ctx } = await setup();
    const s = await lookAheadOpen(ctx);
    const words = "The next session must be 2 to 7 days from today.";
    for (const bad of [d(0), d(1), d(8), d(9)]) {
      await expect(setNextDate(prisma, ctx, s.id, d(0), bad)).rejects.toThrow(words);
    }
    expect((await reloadSession(s.id)).nextDateKey).toBeNull();
    await setNextDate(prisma, ctx, s.id, d(0), d(2));
    await setNextDate(prisma, ctx, s.id, d(0), d(7));
    expect((await reloadSession(s.id)).nextDateKey).toBe(d(7));
    await expect(setNextDate(prisma, ctx, s.id, d(0), "2026-02-30")).rejects.toThrow("Date must be YYYY-MM-DD");
  });

  it("the draft next date never moves the state's due date before Finish (trap 1)", async () => {
    const { user, ctx } = await setup();
    const s = await lookAheadOpen(ctx);
    await setNextDate(prisma, ctx, s.id, d(0), d(6));
    await completeLookAhead(prisma, ctx, s.id, d(0));
    const state = await prisma.rhythmState.findUniqueOrThrow({ where: { userId: user.id } });
    expect(state.nextDueKey).toBeNull();
  });
});

describe("a new next date gathers its days (AC-41) and keeps the day's order (SR0's open row)", () => {
  it("gathers to the day before it, and the next gathered occurrence carries the order set with orderDay", async () => {
    const { user, ctx } = await setup();
    const routine = await prisma.routine.create({
      data: { title: "Daily", status: "active", estimatedTimeMinutes: 10, timeOfDayBlocks: JSON.stringify(["09:00"]), userId: user.id },
    });
    // The horizon Today keeps: today to today+2.
    await runActionGathering(prisma, user.id, { todayDateKey: d(0) });
    const occ = await prisma.action.findFirstOrThrow({ where: { userId: user.id, sourceId: routine.id, forDate: at(d(1)) } });
    const plain = await makeAction(user.id, d(1), { startTimeOfDay: "09:00" });
    await orderDay(prisma, ctx, d(1), [plain.id, occ.id]);
    expect((await reload(occ.id)).sortOrder).toBe(2000);

    const s = await lookAheadOpen(ctx);
    const gatheredOn = async (key: string) =>
      prisma.action.findMany({ where: { userId: user.id, isGathered: true, sourceId: routine.id, forDate: at(key) } });
    expect(await gatheredOn(d(4))).toHaveLength(0);

    await setNextDate(prisma, ctx, s.id, d(0), d(6));
    for (const k of [d(3), d(4), d(5)]) expect(await gatheredOn(k)).toHaveLength(1);
    expect(await gatheredOn(d(6))).toHaveLength(0);
    // The order the person set on the routine's source rides on the new occurrences.
    expect((await gatheredOn(d(4)))[0].sortOrder).toBe(2000);

    const view = await rhythmLookAhead(prisma, ctx, s.id, d(0));
    expect(view.days.find((x) => x.dateKey === d(5))!.items).toHaveLength(1);
  });

  it("gathers again on a retry (a failed gather after the write is not stuck)", async () => {
    const { user, ctx } = await setup();
    const s = await lookAheadOpen(ctx);
    await setNextDate(prisma, ctx, s.id, d(0), d(5));
    const routine = await prisma.routine.create({
      data: { title: "Later", status: "active", estimatedTimeMinutes: 10, timeOfDayBlocks: JSON.stringify(["09:00"]), userId: user.id },
    });
    await setNextDate(prisma, ctx, s.id, d(0), d(5));
    const rows = await prisma.action.findMany({ where: { userId: user.id, sourceId: routine.id, forDate: at(d(4)) } });
    expect(rows).toHaveLength(1);
  });
});

describe("a continued session counts from the day it is continued (J4.11, AC-40)", () => {
  it("pre-fill and limits are from the continuing day, and a stale draft date reads as the pre-fill", async () => {
    const { ctx } = await setup(d(0), 3);
    const s = await lookAheadOpen(ctx, d(0));
    await setNextDate(prisma, ctx, s.id, d(0), d(3));

    const again = await startSession(prisma, ctx, d(15));
    expect(again.id).toBe(s.id);
    expect(again.dateKey).toBe(d(0));
    const view = await rhythmLookAhead(prisma, ctx, s.id, d(15));
    expect(view.nextDateKey).toBe(d(18));
    expect(view.days.map((x) => x.dateKey)).toEqual([d(15), d(16), d(17)]);

    const words = "The next session must be 2 to 7 days from today.";
    await expect(setNextDate(prisma, ctx, s.id, d(15), d(16))).rejects.toThrow(words);
    await expect(setNextDate(prisma, ctx, s.id, d(15), d(23))).rejects.toThrow(words);
    await setNextDate(prisma, ctx, s.id, d(15), d(22));
    expect((await rhythmLookAhead(prisma, ctx, s.id, d(15))).nextDateKey).toBe(d(22));
  });

  it("a stored date left under today+2 is replaced by the pre-fill on completion", async () => {
    const { ctx } = await setup(d(0), 3);
    const s = await lookAheadOpen(ctx, d(0));
    await setNextDate(prisma, ctx, s.id, d(0), d(3));
    await startSession(prisma, ctx, d(2));
    await completeLookAhead(prisma, ctx, s.id, d(2));
    expect((await reloadSession(s.id)).nextDateKey).toBe(d(5));
  });

  it("a write dated before the session's own day is refused, and writes nothing", async () => {
    const { user, ctx } = await setup();
    const s = await lookAheadOpen(ctx, d(5));
    const a = await makeAction(user.id, null);
    const words = "A session can't continue before the day it started.";
    await expect(rhythmLookAhead(prisma, ctx, s.id, d(4))).rejects.toThrow(words);
    await expect(setNextDate(prisma, ctx, s.id, d(4), d(7))).rejects.toThrow(words);
    await expect(planItem(prisma, ctx, { sessionId: s.id, actionId: a.id, dateKey: d(5), todayKey: d(4) })).rejects.toThrow(words);
    await expect(completeLookAhead(prisma, ctx, s.id, d(4))).rejects.toThrow(words);
    const row = await reload(a.id);
    expect(row.tbd).toBeNull();
    expect((await reloadSession(s.id)).lookAheadDoneAt).toBeNull();
  });
});

describe('"From before" is offered once across sessions (AC-51, AC-52)', () => {
  it("lists open, fateless, not-done actions planned before the switch date", async () => {
    const { user, ctx } = await setup(d(0));
    const old = await makeAction(user.id, d(-3));
    await makeAction(user.id, d(-3), { done: true });
    await makeAction(user.id, d(-3), { actionFate: "Backlog" });
    await makeAction(user.id, d(0));
    await makeAction(user.id, null);
    const s = await lookAheadOpen(ctx);
    const view = await rhythmLookAhead(prisma, ctx, s.id, d(0));
    expect(idsOf(view.fromBefore)).toEqual([old.id]);
  });

  it("a session left before marking it shown doesn't spend it; a session that marked it keeps showing it, and no later one does", async () => {
    const { user, ctx } = await setup(d(0));
    const old = await makeAction(user.id, d(-3));

    // Session A reached the look-ahead but never showed the block: left, not finished.
    const a = await lookAheadOpen(ctx, d(0));
    await prisma.rhythmSession.update({ where: { id: a.id }, data: { completedAt: new Date(), openForUserId: null } });

    const b = await lookAheadOpen(ctx, d(3));
    expect(idsOf((await rhythmLookAhead(prisma, ctx, b.id, d(3))).fromBefore)).toEqual([old.id]);
    await markShown(prisma, ctx, b.id, "fromBefore");
    await markShown(prisma, ctx, b.id, "fromBefore");
    expect((await prisma.rhythmState.findFirstOrThrow({ where: { userId: user.id } })).fromBeforeShownSessionId).toBe(b.id);
    // Within the session that showed it, it keeps showing.
    expect(idsOf((await rhythmLookAhead(prisma, ctx, b.id, d(3))).fromBefore)).toEqual([old.id]);
    await prisma.rhythmSession.update({ where: { id: b.id }, data: { completedAt: new Date(), openForUserId: null } });

    const c = await lookAheadOpen(ctx, d(7));
    expect((await rhythmLookAhead(prisma, ctx, c.id, d(7))).fromBefore).toBeNull();
    await markShown(prisma, ctx, c.id, "fromBefore");
    expect((await prisma.rhythmState.findFirstOrThrow({ where: { userId: user.id } })).fromBeforeShownSessionId).toBe(b.id);
    // Leaving it untouched changed nothing.
    expect((await reload(old.id)).actionFate).toBeNull();
  });
});

describe('"From the gap" (AC-67)', () => {
  it("offers the gap's stored items that are still fateless and not done, and marks it shown once", async () => {
    const { user, ctx } = await setup(d(0));
    const keep = await makeAction(user.id, d(0));
    const doneLater = await makeAction(user.id, d(0));
    const goneLater = await makeAction(user.id, d(0));
    const s = await startSession(prisma, ctx, d(15));
    await setGapChoice(prisma, ctx, s.id, "notTracked");
    await completeLookBack(prisma, ctx, s.id);
    await prisma.action.update({ where: { id: doneLater.id }, data: { done: true } });
    await prisma.action.update({ where: { id: goneLater.id }, data: { actionFate: "Backlog" } });

    const view = await rhythmLookAhead(prisma, ctx, s.id, d(15));
    expect(idsOf(view.fromGap)).toEqual([keep.id]);

    await markShown(prisma, ctx, s.id, "fromGap");
    const first = (await prisma.rhythmGap.findUniqueOrThrow({ where: { sessionId: s.id } })).shownAt;
    expect(first).not.toBeNull();
    await markShown(prisma, ctx, s.id, "fromGap");
    expect((await prisma.rhythmGap.findUniqueOrThrow({ where: { sessionId: s.id } })).shownAt).toEqual(first);
    // Still shown in this session.
    expect(idsOf((await rhythmLookAhead(prisma, ctx, s.id, d(15))).fromGap)).toEqual([keep.id]);
  });

  it("is null when the session has no stored gap", async () => {
    const { ctx } = await setup(d(0));
    const s = await lookAheadOpen(ctx);
    expect((await rhythmLookAhead(prisma, ctx, s.id, d(0))).fromGap).toBeNull();
  });
});

describe("let them all go, and its undo (AC-51, AC-67)", () => {
  it("archives the block's items, ignores ids not in the block, and the undo restores them", async () => {
    const { user, ctx } = await setup(d(0));
    const a = await makeAction(user.id, d(-2));
    const b = await makeAction(user.id, d(-1));
    const notInBlock = await makeAction(user.id, d(2));
    const s = await lookAheadOpen(ctx);

    await letAllGo(prisma, ctx, s.id, "fromBefore", [a.id, b.id, notInBlock.id], false);
    expect((await reload(a.id)).actionFate).toBe("PassedArchived");
    expect((await reload(b.id)).actionFate).toBe("PassedArchived");
    expect((await reload(notInBlock.id)).actionFate).toBeNull();
    expect((await rhythmLookAhead(prisma, ctx, s.id, d(0))).fromBefore).toEqual([]);
    // A retry is harmless.
    await letAllGo(prisma, ctx, s.id, "fromBefore", [a.id, b.id], false);

    await letAllGo(prisma, ctx, s.id, "fromBefore", [a.id, b.id, notInBlock.id], true);
    expect((await reload(a.id)).actionFate).toBeNull();
    expect((await reload(b.id)).actionFate).toBeNull();
    expect((await reload(notInBlock.id)).actionFate).toBeNull();
  });

  it("the undo leaves a fate other than PassedArchived alone; the gap block works the same way", async () => {
    const { user, ctx } = await setup(d(0));
    const gapItem = await makeAction(user.id, d(0));
    const aside = await makeAction(user.id, d(-5), { actionFate: "Backlog" });
    const s = await startSession(prisma, ctx, d(15));
    await setGapChoice(prisma, ctx, s.id, "notTracked");
    await completeLookBack(prisma, ctx, s.id);

    await letAllGo(prisma, ctx, s.id, "fromGap", [gapItem.id], false);
    expect((await reload(gapItem.id)).actionFate).toBe("PassedArchived");
    await letAllGo(prisma, ctx, s.id, "fromGap", [gapItem.id, aside.id], true);
    expect((await reload(gapItem.id)).actionFate).toBeNull();
    expect((await reload(aside.id)).actionFate).toBe("Backlog");
  });
});

describe('"No date yet" (AC-44, PD-7c)', () => {
  it("lists undated actions with no fate that are not done, and no counts", async () => {
    const { user, ctx } = await setup(d(0));
    const open = await makeAction(user.id, null);
    await makeAction(user.id, null, { done: true });
    await makeAction(user.id, null, { actionFate: "PassedArchived" });
    await makeAction(user.id, d(1));
    const gathered = await makeAction(user.id, null, { isGathered: true, forDate: null });
    const s = await lookAheadOpen(ctx);
    const view = await rhythmLookAhead(prisma, ctx, s.id, d(0));
    expect(idsOf(view.noDate)).toEqual([open.id, gathered.id].sort());
    expect(Object.keys(view).sort()).toEqual(
      ["days", "fromBefore", "fromGap", "nextDateKey", "noDate", "place", "sessionId", "whenTime"]
    );
  });
});

describe("move, time, remove and undo (AC-43, AC-44)", () => {
  it("places a no-date action on a shown day, sets its time, and freezes its first due date", async () => {
    const { user, ctx } = await setup(d(0));
    const a = await makeAction(user.id, null);
    const s = await lookAheadOpen(ctx);
    await planItem(prisma, ctx, { sessionId: s.id, actionId: a.id, dateKey: d(1), startTimeOfDay: "10:30", todayKey: d(0) });
    const row = await reload(a.id);
    expect(row.tbd).toEqual(at(d(1)));
    expect(row.startTimeOfDay).toBe("10:30");
    expect(row.firstDueKey).toBe(d(1));

    const view = await rhythmLookAhead(prisma, ctx, s.id, d(0));
    expect(view.days.find((x) => x.dateKey === d(1))!.items.map((i) => i.action.id)).toEqual([a.id]);
    expect(view.noDate).toEqual([]);

    // A later move keeps the day it was first due; an omitted time is left.
    await planItem(prisma, ctx, { sessionId: s.id, actionId: a.id, dateKey: d(2), todayKey: d(0) });
    const moved = await reload(a.id);
    expect(moved.tbd).toEqual(at(d(2)));
    expect(moved.firstDueKey).toBe(d(1));
    expect(moved.startTimeOfDay).toBe("10:30");
  });

  it("freezes a legacy dated action's current day before it moves, and a legacy gathered row's key", async () => {
    const { user, ctx } = await setup(d(0));
    const legacy = await makeAction(user.id, d(1), { firstDueKey: null });
    const gathered = await makeAction(user.id, null, {
      isGathered: true,
      forDate: at(d(1)),
      sourceType: "routine",
      sourceId: "legacy-source",
      gatherKey: null,
    });
    const s = await lookAheadOpen(ctx);
    await planItem(prisma, ctx, { sessionId: s.id, actionId: legacy.id, dateKey: d(2), todayKey: d(0) });
    expect((await reload(legacy.id)).firstDueKey).toBe(d(1));
    await planItem(prisma, ctx, { sessionId: s.id, actionId: gathered.id, dateKey: d(2), todayKey: d(0) });
    const g = await reload(gathered.id);
    expect(g.forDate).toEqual(at(d(2)));
    expect(g.tbd).toBeNull();
    expect(g.gatherKey).not.toBeNull();
    expect(g.firstDueKey).toBe(d(1));
  });

  it('"Later…" has no upper bound, and "no date" keeps the time', async () => {
    const { user, ctx } = await setup(d(0));
    const a = await makeAction(user.id, d(1), { startTimeOfDay: "08:00" });
    const s = await lookAheadOpen(ctx);
    await planItem(prisma, ctx, { sessionId: s.id, actionId: a.id, dateKey: d(40), todayKey: d(0) });
    expect((await reload(a.id)).tbd).toEqual(at(d(40)));
    await planItem(prisma, ctx, { sessionId: s.id, actionId: a.id, dateKey: null, todayKey: d(0) });
    const row = await reload(a.id);
    expect(row.tbd).toBeNull();
    expect(row.startTimeOfDay).toBe("08:00");
    expect(row.firstDueKey).toBe(d(1));
  });

  it("refuses a day before today, a bad day and a bad time, writing nothing", async () => {
    const { user, ctx } = await setup(d(0));
    const a = await makeAction(user.id, d(1), { startTimeOfDay: "08:00" });
    const s = await lookAheadOpen(ctx);
    await expect(planItem(prisma, ctx, { sessionId: s.id, actionId: a.id, dateKey: d(-1), todayKey: d(0) })).rejects.toThrow(
      "That day isn't one of the days being planned."
    );
    await expect(planItem(prisma, ctx, { sessionId: s.id, actionId: a.id, dateKey: "nope", todayKey: d(0) })).rejects.toThrow(
      "Date must be YYYY-MM-DD"
    );
    await expect(
      planItem(prisma, ctx, { sessionId: s.id, actionId: a.id, dateKey: d(2), startTimeOfDay: "25:00", todayKey: d(0) })
    ).rejects.toThrow("Time must be HH:mm");
    const row = await reload(a.id);
    expect(row.tbd).toEqual(at(d(1)));
    expect(row.startTimeOfDay).toBe("08:00");
  });

  it("clears a time with null", async () => {
    const { user, ctx } = await setup(d(0));
    const a = await makeAction(user.id, d(1), { startTimeOfDay: "08:00" });
    const s = await lookAheadOpen(ctx);
    await planItem(prisma, ctx, { sessionId: s.id, actionId: a.id, dateKey: d(1), startTimeOfDay: null, todayKey: d(0) });
    expect((await reload(a.id)).startTimeOfDay).toBeNull();
  });

  it("remove sets PassedArchived, the undo clears only that", async () => {
    const { user, ctx } = await setup(d(0));
    const a = await makeAction(user.id, d(1));
    const aside = await makeAction(user.id, d(1), { actionFate: "Backlog" });
    const s = await lookAheadOpen(ctx);
    await removeItem(prisma, ctx, s.id, a.id, true);
    expect((await reload(a.id)).actionFate).toBe("PassedArchived");
    expect((await rhythmLookAhead(prisma, ctx, s.id, d(0))).days[1].items).toEqual([]);
    await removeItem(prisma, ctx, s.id, a.id, false);
    expect((await reload(a.id)).actionFate).toBeNull();
    await removeItem(prisma, ctx, s.id, aside.id, false);
    expect((await reload(aside.id)).actionFate).toBe("Backlog");
  });
});

describe("when and where (AC-46, J5.5)", () => {
  it("is refused before the look-ahead is completed", async () => {
    const { ctx } = await setup();
    const s = await lookAheadOpen(ctx);
    await expect(setWhenWhere(prisma, ctx, s.id, "18:00", "Cafe")).rejects.toThrow(NOT_OPEN);
  });

  it("stores a time and a trimmed place, clears with null or empty, refuses 81 characters", async () => {
    const { ctx } = await setup();
    const s = await lookAheadOpen(ctx);
    await completeLookAhead(prisma, ctx, s.id, d(0));
    await setWhenWhere(prisma, ctx, s.id, "18:30", "  The corner cafe  ");
    let row = await reloadSession(s.id);
    expect(row.whenTime).toBe("18:30");
    expect(row.place).toBe("The corner cafe");

    await expect(setWhenWhere(prisma, ctx, s.id, "18:30", "x".repeat(120))).rejects.toThrow(
      "A place can be at most 80 characters."
    );
    await expect(setWhenWhere(prisma, ctx, s.id, "18:30", "x".repeat(81))).rejects.toThrow(
      "A place can be at most 80 characters."
    );
    await expect(setWhenWhere(prisma, ctx, s.id, "6pm", "ok")).rejects.toThrow("Time must be HH:mm");
    row = await reloadSession(s.id);
    expect(row.place).toBe("The corner cafe");

    await setWhenWhere(prisma, ctx, s.id, "18:30", "x".repeat(80));
    expect((await reloadSession(s.id)).place).toHaveLength(80);
    await setWhenWhere(prisma, ctx, s.id, null, "   ");
    row = await reloadSession(s.id);
    expect(row.whenTime).toBeNull();
    expect(row.place).toBeNull();
  });
});

describe("Finish (AC-46, AC-56)", () => {
  it("is refused until the look-back and the look-ahead are done", async () => {
    const { ctx } = await setup();
    const s = await startSession(prisma, ctx, d(0));
    await expect(finishSession(prisma, ctx, s.id, d(0))).rejects.toThrow(NOT_OPEN);
    await completeLookBack(prisma, ctx, s.id);
    await expect(finishSession(prisma, ctx, s.id, d(0))).rejects.toThrow(NOT_OPEN);
    expect((await reloadSession(s.id)).completedAt).toBeNull();
  });

  it("sets the due date and the spacing, frees the open slot, and the session is then finished", async () => {
    const { user, ctx } = await setup(d(0), 3);
    const s = await lookAheadOpen(ctx);
    await setNextDate(prisma, ctx, s.id, d(0), d(5));
    await completeLookAhead(prisma, ctx, s.id, d(0));
    await finishSession(prisma, ctx, s.id, d(0));

    const row = await reloadSession(s.id);
    expect(row.completedAt).not.toBeNull();
    expect(row.openForUserId).toBeNull();
    expect(row.nextDateKey).toBe(d(5));
    const state = await prisma.rhythmState.findUniqueOrThrow({ where: { userId: user.id } });
    expect(state.nextDueKey).toBe(d(5));
    expect(state.spacingDays).toBe(5);

    await expect(finishSession(prisma, ctx, s.id, d(0))).rejects.toThrow(FINISHED);
    await expect(setNextDate(prisma, ctx, s.id, d(0), d(4))).rejects.toThrow(FINISHED);
    await expect(planItem(prisma, ctx, { sessionId: s.id, actionId: "x", dateKey: null, todayKey: d(0) })).rejects.toThrow(FINISHED);
    // The slot is free for the next session.
    const next = await startSession(prisma, ctx, d(5));
    expect(next.id).not.toBe(s.id);
  });

  it("with the pre-fill alone, the due date is today plus the spacing (spacing 2 stays 2)", async () => {
    const { user, ctx } = await setup(d(0), 2);
    const s = await lookAheadOpen(ctx);
    await completeLookAhead(prisma, ctx, s.id, d(0));
    await finishSession(prisma, ctx, s.id, d(0));
    const state = await prisma.rhythmState.findUniqueOrThrow({ where: { userId: user.id } });
    expect(state.nextDueKey).toBe(d(2));
    expect(state.spacingDays).toBe(2);
  });

  it("a session continued days later can end more than 7 days from its date: spacing unchanged (trap 2)", async () => {
    const { user, ctx } = await setup(d(0), 3);
    const s = await lookAheadOpen(ctx, d(0));
    await startSession(prisma, ctx, d(10));
    await setNextDate(prisma, ctx, s.id, d(10), d(14));
    await completeLookAhead(prisma, ctx, s.id, d(10));
    await finishSession(prisma, ctx, s.id, d(10));
    const state = await prisma.rhythmState.findUniqueOrThrow({ where: { userId: user.id } });
    expect(state.nextDueKey).toBe(d(14));
    expect(state.spacingDays).toBe(3);
  });

  it("finished on a later day than the look-ahead was completed, a stale next date is replaced, never written past (J4.11; verify SR5)", async () => {
    const { user, ctx } = await setup(d(0), 3);
    const s = await lookAheadOpen(ctx, d(0));
    await completeLookAhead(prisma, ctx, s.id, d(0)); // stores d(3)
    await startSession(prisma, ctx, d(5)); // continued at the last step
    expect((await rhythmLookAhead(prisma, ctx, s.id, d(5))).nextDateKey).toBe(d(8));
    await expect(finishSession(prisma, ctx, s.id, d(-1))).rejects.toThrow("A session can't continue before the day it started.");
    await finishSession(prisma, ctx, s.id, d(5));
    const state = await prisma.rhythmState.findUniqueOrThrow({ where: { userId: user.id } });
    expect(state.nextDueKey).toBe(d(8));
    expect(state.spacingDays).toBe(3);
    expect((await reloadSession(s.id)).nextDateKey).toBe(d(8));
    expect((await rhythmStatus(prisma, user.id, d(5))).state).toBe("next");
  });
});

describe("the look-ahead waits for the look-back", () => {
  it("the query and all eight writes refuse with the exact words, and write nothing", async () => {
    const { user, ctx } = await setup();
    const s = await startSession(prisma, ctx, d(0));
    const a = await makeAction(user.id, d(1));
    const before = JSON.stringify({ s: await prisma.rhythmSession.findMany(), a: await prisma.action.findMany(), st: await prisma.rhythmState.findMany() });

    await expect(rhythmLookAhead(prisma, ctx, s.id, d(0))).rejects.toThrow(NOT_OPEN);
    await expect(setNextDate(prisma, ctx, s.id, d(0), d(4))).rejects.toThrow(NOT_OPEN);
    await expect(markShown(prisma, ctx, s.id, "fromBefore")).rejects.toThrow(NOT_OPEN);
    await expect(letAllGo(prisma, ctx, s.id, "fromBefore", [a.id], false)).rejects.toThrow(NOT_OPEN);
    await expect(planItem(prisma, ctx, { sessionId: s.id, actionId: a.id, dateKey: d(2), todayKey: d(0) })).rejects.toThrow(NOT_OPEN);
    await expect(removeItem(prisma, ctx, s.id, a.id, true)).rejects.toThrow(NOT_OPEN);
    await expect(completeLookAhead(prisma, ctx, s.id, d(0))).rejects.toThrow(NOT_OPEN);
    await expect(setWhenWhere(prisma, ctx, s.id, null, null)).rejects.toThrow(NOT_OPEN);
    await expect(finishSession(prisma, ctx, s.id, d(0))).rejects.toThrow(NOT_OPEN);

    const after = JSON.stringify({ s: await prisma.rhythmSession.findMany(), a: await prisma.action.findMany(), st: await prisma.rhythmState.findMany() });
    expect(after).toBe(before);
  });
});

describe("a second account is refused, and nothing is written (J5.7, AC-63)", () => {
  it("the query and all eight mutations", async () => {
    const { user, ctx } = await setup(d(0));
    const mine = await makeAction(user.id, d(-2));
    const s = await lookAheadOpen(ctx);
    await completeLookAhead(prisma, ctx, s.id, d(0));
    await markShown(prisma, ctx, s.id, "fromBefore");

    const intruder = await createTestUser({ email: "intruder@example.com" });
    const bad = makeCtx(intruder);
    const snapshot = async () =>
      JSON.stringify({
        sessions: await prisma.rhythmSession.findMany(),
        actions: await prisma.action.findMany(),
        states: await prisma.rhythmState.findMany(),
        gaps: await prisma.rhythmGap.findMany(),
      });
    const before = await snapshot();

    await expect(rhythmLookAhead(prisma, bad, s.id, d(0))).rejects.toThrow("Not found");
    await expect(setNextDate(prisma, bad, s.id, d(0), d(5))).rejects.toThrow("Not found");
    await expect(markShown(prisma, bad, s.id, "fromBefore")).rejects.toThrow("Not found");
    await expect(letAllGo(prisma, bad, s.id, "fromBefore", [mine.id], false)).rejects.toThrow("Not found");
    await expect(planItem(prisma, bad, { sessionId: s.id, actionId: mine.id, dateKey: d(1), todayKey: d(0) })).rejects.toThrow("Not found");
    await expect(removeItem(prisma, bad, s.id, mine.id, true)).rejects.toThrow("Not found");
    await expect(completeLookAhead(prisma, bad, s.id, d(0))).rejects.toThrow("Not found");
    await expect(setWhenWhere(prisma, bad, s.id, "10:00", "Mine")).rejects.toThrow("Not found");
    await expect(finishSession(prisma, bad, s.id, d(0))).rejects.toThrow("Not found");

    // The intruder's own session, with G's action.
    const own = await lookAheadOpen(bad, d(0));
    await expect(letAllGo(prisma, bad, own.id, "fromBefore", [mine.id], false)).rejects.toThrow("Not found");
    await expect(planItem(prisma, bad, { sessionId: own.id, actionId: mine.id, dateKey: d(1), todayKey: d(0) })).rejects.toThrow("Not found");
    await expect(removeItem(prisma, bad, own.id, mine.id, true)).rejects.toThrow("Not found");
    await prisma.rhythmSession.delete({ where: { id: own.id } });
    await prisma.rhythmState.deleteMany({ where: { userId: intruder.id } });

    expect(await snapshot()).toBe(before);
  });

  it("every resolver needs a login", async () => {
    const q: any = queryResolvers;
    const m: any = mutationResolvers;
    await expect(q.rhythmLookAhead(null, { sessionId: "x", todayKey: d(1) }, { prisma })).rejects.toThrow("Unauthorized");
    for (const name of ["setNextDate", "markShown", "letAllGo", "planItem", "removeItem", "completeLookAhead", "setWhenWhere", "finishSession"]) {
      await expect(m[name](null, { sessionId: "x" }, { prisma })).rejects.toThrow("Unauthorized");
    }
  });
});
