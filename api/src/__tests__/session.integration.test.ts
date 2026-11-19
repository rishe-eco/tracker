import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma, clearDb, createTestUser, makeCtx } from "../test/helpers";
import {
  answerItem,
  completeLookBack,
  confirmCrossed,
  rhythmSession,
  setDontAsk,
  setGapChoice,
  startSession,
} from "../services/rhythm/session";
import { gatheredActionKey } from "../services/actionGathering";
import { queryResolvers } from "../graphql/resolvers/query";

// T0 = 2026-12-01: every key below is T0 plus an offset, never today's date.
const T0 = "2026-12-01";
const d = (n: number) => {
  const x = new Date(T0 + "T12:00:00.000Z");
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
};
const at = (key: string) => new Date(key + "T00:00:00.000Z");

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

function makeAction(userId: string, planned: string | null, extra: Record<string, unknown> = {}) {
  return prisma.action.create({
    data: { title: "Action", userId, ...(planned ? { tbd: at(planned) } : {}), ...extra },
  });
}

function answer(ctx: ReturnType<typeof makeCtx>, sessionId: string, actionId: string, dateKey: string, a: any, extra: any = {}) {
  return answerItem(prisma, ctx, { sessionId, actionId, dateKey, answer: a, todayKey: d(5), ...extra });
}

const ids = (view: { days: Array<{ items: Array<{ action: { id: string } }> }> } | null) =>
  (view?.days ?? []).flatMap((day) => day.items.map((i) => i.action.id));

describe("startSession: the range (AC-28, AC-29, AC-31, AC-39)", () => {
  it("the first range runs from the switch date to yesterday (J1.6)", async () => {
    const { ctx } = await setup(d(0));
    const view = await startSession(prisma, ctx, d(2));
    expect(view.dateKey).toBe(d(2));
    expect(view.lookBackFromKey).toBe(d(0));
    expect(view.lookBackToKey).toBe(d(1));
    expect(view.step).toBe("lookBack");
    expect(view.lookBackStartedAt).not.toBeNull();
    expect(view.gap).toBeNull();
  });

  it("an empty range is stored as is and has no days", async () => {
    const { ctx } = await setup(d(0));
    const view = await startSession(prisma, ctx, d(0));
    expect(view.lookBackFromKey).toBe(d(0));
    expect(view.lookBackToKey).toBe(d(-1));
    expect(view.days).toEqual([]);
  });

  it("with no rhythm state yet, creates one dated today (card decision 2)", async () => {
    const user = await createTestUser();
    const view = await startSession(prisma, makeCtx(user), d(4));
    const state = await prisma.rhythmState.findUniqueOrThrow({ where: { userId: user.id } });
    expect(state.switchDateKey).toBe(d(4));
    expect(view.days).toEqual([]);
  });

  it("a later range starts at the last completed session's date, inclusive", async () => {
    const { user, ctx } = await setup(d(0));
    await prisma.rhythmSession.create({
      data: { userId: user.id, dateKey: d(3), lookBackFromKey: d(0), lookBackToKey: d(2), completedAt: new Date() },
    });
    await prisma.rhythmSession.create({
      data: { userId: user.id, dateKey: d(1), lookBackFromKey: d(0), lookBackToKey: d(0), completedAt: new Date(Date.now() - 5000) },
    });
    const view = await startSession(prisma, ctx, d(6));
    expect(view.lookBackFromKey).toBe(d(3));
    expect(view.lookBackToKey).toBe(d(5));
  });

  it("a continued session keeps its date, range and answers (J4.11); a day before its own is refused", async () => {
    const { user, ctx } = await setup(d(0));
    const first = await startSession(prisma, ctx, d(3));
    const a = await makeAction(user.id, d(1));
    await answer(ctx, first.id, a.id, d(1), "happened");

    const again = await startSession(prisma, ctx, d(15));
    expect(again.id).toBe(first.id);
    expect(again.dateKey).toBe(d(3));
    expect(again.lookBackFromKey).toBe(d(0));
    expect(again.lookBackToKey).toBe(d(2));
    expect(again.days[0].items[0].answer).toBe("happened");

    await expect(startSession(prisma, ctx, d(2))).rejects.toThrow("A session can't continue before the day it started.");
    await expect(startSession(prisma, ctx, "2026-13-40")).rejects.toThrow("Date must be YYYY-MM-DD");
  });

  it("two concurrent starts give one session (J5.8)", async () => {
    const { user, ctx } = await setup(d(0));
    const [a, b] = await Promise.all([startSession(prisma, ctx, d(3)), startSession(prisma, ctx, d(3))]);
    expect(a.id).toBe(b.id);
    expect(await prisma.rhythmSession.count({ where: { userId: user.id } })).toBe(1);
  });

  it("rhythmSession returns the open session or null, and never creates one", async () => {
    const { user, ctx } = await setup(d(0));
    expect(await rhythmSession(prisma, user.id, d(3))).toBeNull();
    expect(await prisma.rhythmSession.count()).toBe(0);
    const started = await startSession(prisma, ctx, d(3));
    expect((await rhythmSession(prisma, user.id, d(9)))?.id).toBe(started.id);
    const viaResolver = await (queryResolvers as any).rhythmSession(null, { todayKey: d(3) }, ctx);
    expect(viaResolver.id).toBe(started.id);
  });

  it("step follows the stored times", async () => {
    const { ctx } = await setup(d(0));
    const s = await startSession(prisma, ctx, d(3));
    await completeLookBack(prisma, ctx, s.id);
    expect((await rhythmSession(prisma, ctx.user.id, d(3)))?.step).toBe("lookAhead");
    await prisma.rhythmSession.update({ where: { id: s.id }, data: { lookAheadDoneAt: new Date() } });
    expect((await rhythmSession(prisma, ctx.user.id, d(3)))?.step).toBe("finish");
  });
});

describe("the items (PD-13)", () => {
  it("lists ask-me fateless actions by planned day, oldest first; leaves out dontAsk, justToKnow, fated, legacy done, other days", async () => {
    const { user, ctx } = await setup(d(0));
    const second = await makeAction(user.id, d(2));
    const first = await makeAction(user.id, d(1));
    const gathered = await makeAction(user.id, null, { isGathered: true, forDate: at(d(1)), sourceType: "routine", sourceId: "r1" });
    await makeAction(user.id, d(1), { reviewSetting: "dontAsk" });
    await makeAction(user.id, d(1), { reviewSetting: "justToKnow" });
    await makeAction(user.id, d(1), { actionFate: "Backlog" });
    await makeAction(user.id, d(1), { done: true }); // done before the switch: no answered record
    await makeAction(user.id, d(5)); // after the range
    await makeAction(user.id, null); // no date

    const view = await startSession(prisma, ctx, d(3));
    expect(view.days.map((x) => x.dateKey)).toEqual([d(1), d(2)]);
    expect(new Set(view.days[0].items.map((i) => i.action.id))).toEqual(new Set([first.id, gathered.id]));
    expect(view.days[1].items[0].action.id).toBe(second.id);
  });

  it("a crossed item arrives pre-filled happened; an uncrossed earlier-day item with no record is asked as usual (SR3 row 4)", async () => {
    const { user, ctx } = await setup(d(0));
    const crossed = await makeAction(user.id, d(1));
    const plain = await makeAction(user.id, d(1));
    await prisma.dayRecord.create({ data: { actionId: crossed.id, userId: user.id, dateKey: d(1), crossedAt: new Date() } });
    const view = await startSession(prisma, ctx, d(3));
    const items = Object.fromEntries(view.days[0].items.map((i) => [i.action.id, i]));
    expect(items[crossed.id]).toMatchObject({ answer: "happened", prefilled: true, crossed: true });
    expect(items[plain.id]).toMatchObject({ answer: null, prefilled: false, crossed: false });
  });

  it("an action answered in another session is absent; one answered in this session stays, whatever its fate or day", async () => {
    const { user, ctx } = await setup(d(0));
    const old = await prisma.rhythmSession.create({
      data: { userId: user.id, dateKey: d(0), lookBackFromKey: d(0), lookBackToKey: d(0), completedAt: new Date() },
    });
    const other = await makeAction(user.id, d(1));
    await prisma.dayRecord.create({
      data: { actionId: other.id, userId: user.id, dateKey: d(1), answer: "didntHappen", answerSessionId: old.id, answeredAt: new Date() },
    });
    const mine = await makeAction(user.id, d(1));
    // Range now starts at d(0) (the completed session's date), so d(1) is in range.
    const s = await startSession(prisma, ctx, d(3));
    expect(ids(s)).toEqual([mine.id]);

    await answer(ctx, s.id, mine.id, d(1), "noLongerMatters");
    const after = await rhythmSession(prisma, user.id, d(3));
    expect(ids(after)).toEqual([mine.id]); // PassedArchived now, still shown (dimmed row)
    expect(after!.days[0].items[0].answer).toBe("noLongerMatters");

    await answer(ctx, s.id, mine.id, d(1), "didntHappen", { followUp: "moved", moveToKey: d(6) });
    expect(ids(await rhythmSession(prisma, user.id, d(3)))).toEqual([mine.id]); // planned d(6) now
  });

  it("a day of the range has no cap; views carry no counts", async () => {
    const { user, ctx } = await setup(d(0));
    await prisma.action.createMany({ data: Array.from({ length: 30 }, (_, i) => ({ title: `A${i}`, userId: user.id, tbd: at(d(1)) })) });
    const view = await startSession(prisma, ctx, d(3));
    expect(view.days[0].items).toHaveLength(30);
    expect(Object.keys(view).sort()).toEqual(
      ["dateKey", "days", "gap", "gapChoice", "id", "lookBackFinishedAt", "lookBackFromKey", "lookBackStartedAt", "lookBackToKey", "step"]
    );
  });
});

describe("answerItem (AC-33 to AC-36, AC-65, AC-66)", () => {
  it("happened stores answer, time, session and sets done (AC-33, AC-36)", async () => {
    const { user, ctx } = await setup(d(0));
    const s = await startSession(prisma, ctx, d(3));
    const a = await makeAction(user.id, d(1));
    await answer(ctx, s.id, a.id, d(1), "happened");
    const rec = await prisma.dayRecord.findUniqueOrThrow({ where: { actionId_dateKey: { actionId: a.id, dateKey: d(1) } } });
    expect(rec).toMatchObject({ answer: "happened", answerSessionId: s.id, followUp: null });
    expect(rec.answeredAt).not.toBeNull();
    expect((await prisma.action.findUniqueOrThrow({ where: { id: a.id } })).done).toBe(true);
  });

  it("done holds across two days: changing one away from happened keeps it while another day says happened (AC-36)", async () => {
    const { user, ctx } = await setup(d(0));
    const s = await startSession(prisma, ctx, d(3));
    const a = await makeAction(user.id, d(1));
    await prisma.dayRecord.create({
      data: { actionId: a.id, userId: user.id, dateKey: d(2), answer: "happened", answerSessionId: s.id, answeredAt: new Date() },
    });
    await answer(ctx, s.id, a.id, d(1), "happened");
    await answer(ctx, s.id, a.id, d(1), "partly");
    expect((await prisma.action.findUniqueOrThrow({ where: { id: a.id } })).done).toBe(true);
    await prisma.dayRecord.update({ where: { actionId_dateKey: { actionId: a.id, dateKey: d(2) } }, data: { answer: "partly" } });
    await answer(ctx, s.id, a.id, d(1), "didntHappen");
    expect((await prisma.action.findUniqueOrThrow({ where: { id: a.id } })).done).toBe(false);
  });

  it("didn't happen: set aside is Backlog, let go is PassedArchived; no longer matters is PassedArchived (AC-34, AC-35)", async () => {
    const { user, ctx } = await setup(d(0));
    const s = await startSession(prisma, ctx, d(3));
    const a = await makeAction(user.id, d(1));
    const b = await makeAction(user.id, d(1));
    const c = await makeAction(user.id, d(1));
    await answer(ctx, s.id, a.id, d(1), "didntHappen", { followUp: "setAside" });
    await answer(ctx, s.id, b.id, d(1), "didntHappen", { followUp: "letGo" });
    await answer(ctx, s.id, c.id, d(1), "noLongerMatters");
    const fate = async (id: string) => (await prisma.action.findUniqueOrThrow({ where: { id } })).actionFate;
    expect([await fate(a.id), await fate(b.id), await fate(c.id)]).toEqual(["Backlog", "PassedArchived", "PassedArchived"]);
  });

  it("with no follow-up the action stays on its day (AC-34)", async () => {
    const { user, ctx } = await setup(d(0));
    const s = await startSession(prisma, ctx, d(3));
    const a = await makeAction(user.id, d(1));
    await answer(ctx, s.id, a.id, d(1), "didntHappen");
    const row = await prisma.action.findUniqueOrThrow({ where: { id: a.id } });
    expect(row.tbd).toEqual(at(d(1)));
    expect(row.actionFate).toBeNull();
  });

  it("a move keeps the earlier day's record, freezes firstDueKey, and stays when the answer changes (AC-34, AC-66)", async () => {
    const { user, ctx } = await setup(d(0));
    const s = await startSession(prisma, ctx, d(3));
    const a = await makeAction(user.id, d(1)); // legacy: no firstDueKey
    await answer(ctx, s.id, a.id, d(1), "partly", { followUp: "moved", moveToKey: d(5) });
    let row = await prisma.action.findUniqueOrThrow({ where: { id: a.id } });
    expect(row.tbd).toEqual(at(d(5)));
    expect(row.firstDueKey).toBe(d(1));
    expect(await prisma.dayRecord.findUnique({ where: { actionId_dateKey: { actionId: a.id, dateKey: d(1) } } })).toMatchObject({ followUp: "moved" });

    await answer(ctx, s.id, a.id, d(1), "happened");
    row = await prisma.action.findUniqueOrThrow({ where: { id: a.id } });
    expect(row.tbd).toEqual(at(d(5))); // a move stays
    expect(row.done).toBe(true);
  });

  it("a move of a legacy gathered row writes forDate and freezes its gatherKey first", async () => {
    const { user, ctx } = await setup(d(0));
    const s = await startSession(prisma, ctx, d(3));
    const g = await makeAction(user.id, null, {
      isGathered: true, forDate: at(d(1)), sourceType: "interval", sourceId: "i1", startTimeOfDay: "09:00",
    });
    const key = gatheredActionKey(g);
    await answer(ctx, s.id, g.id, d(1), "didntHappen", { followUp: "moved", moveToKey: d(5) });
    const row = await prisma.action.findUniqueOrThrow({ where: { id: g.id } });
    expect(row.forDate).toEqual(at(d(5)));
    expect(row.tbd).toBeNull();
    expect(row.gatherKey).toBe(key);
  });

  it("the move bound is todayKey to todayKey + spacing - 1 (AC-65)", async () => {
    const { user, ctx } = await setup(d(0), 3);
    const s = await startSession(prisma, ctx, d(3));
    const a = await makeAction(user.id, d(1));
    const msg = "That day isn't one of the days being planned.";
    const move = (key: string) => answerItem(prisma, ctx, {
      sessionId: s.id, actionId: a.id, dateKey: d(1), answer: "didntHappen", followUp: "moved", moveToKey: key, todayKey: d(10),
    });
    await expect(move(d(9))).rejects.toThrow(msg);
    await expect(move(d(13))).rejects.toThrow(msg); // the pre-filled next date itself
    await move(d(10));
    await move(d(12));
    expect((await prisma.action.findUniqueOrThrow({ where: { id: a.id } })).tbd).toEqual(at(d(12)));
  });

  it("a write whose todayKey is before the session's date is refused (PD-8), so a move can't land in the range and list an item twice", async () => {
    // verify SR4: a todayKey before the session's own date let a move land on
    // a day of the look-back, and the action was listed on both days.
    const { user, ctx } = await setup(d(0));
    const s = await startSession(prisma, ctx, d(5)); // range d0..d4, gap d0..d1
    const a = await makeAction(user.id, d(3));
    const msg = "A session can't continue before the day it started.";
    await expect(answerItem(prisma, ctx, {
      sessionId: s.id, actionId: a.id, dateKey: d(3), answer: "partly", followUp: "moved", moveToKey: d(4), todayKey: d(4),
    })).rejects.toThrow(msg);
    await expect(setDontAsk(prisma, ctx, s.id, a.id, true, d(4))).rejects.toThrow(msg);
    expect(ids(await rhythmSession(prisma, user.id, d(5)))).toEqual([a.id]);
    expect(await prisma.dayRecord.count()).toBe(0);
    expect((await prisma.action.findUniqueOrThrow({ where: { id: a.id } })).reviewSetting).toBe("ask");
  });

  it("restores the fate an answer set when it changes (AC-66), including a non-null prior fate", async () => {
    const { user, ctx } = await setup(d(0));
    const s = await startSession(prisma, ctx, d(3));
    const a = await makeAction(user.id, d(1));
    await answer(ctx, s.id, a.id, d(1), "noLongerMatters");
    expect((await prisma.action.findUniqueOrThrow({ where: { id: a.id } })).actionFate).toBe("PassedArchived");
    await answer(ctx, s.id, a.id, d(1), "happened");
    expect((await prisma.action.findUniqueOrThrow({ where: { id: a.id } })).actionFate).toBeNull();

    await answer(ctx, s.id, a.id, d(1), "didntHappen", { followUp: "setAside" });
    expect((await prisma.action.findUniqueOrThrow({ where: { id: a.id } })).actionFate).toBe("Backlog");
    await answer(ctx, s.id, a.id, d(1), "didntHappen", { followUp: "letGo" });
    expect((await prisma.action.findUniqueOrThrow({ where: { id: a.id } })).actionFate).toBe("PassedArchived");
    await answer(ctx, s.id, a.id, d(1), "partly");
    expect((await prisma.action.findUniqueOrThrow({ where: { id: a.id } })).actionFate).toBeNull();

    // priorFate that isn't null: the record says it replaced Postponed.
    const p = await makeAction(user.id, d(1), { actionFate: "PassedArchived" });
    await prisma.dayRecord.create({
      data: { actionId: p.id, userId: user.id, dateKey: d(1), answer: "noLongerMatters", answerSessionId: s.id, answeredAt: new Date(), priorFate: "Postponed" },
    });
    await answer(ctx, s.id, p.id, d(1), "happened");
    expect((await prisma.action.findUniqueOrThrow({ where: { id: p.id } })).actionFate).toBe("Postponed");
  });

  it("does not stomp a fate somebody else set since", async () => {
    const { user, ctx } = await setup(d(0));
    const s = await startSession(prisma, ctx, d(3));
    const a = await makeAction(user.id, d(1));
    await answer(ctx, s.id, a.id, d(1), "noLongerMatters");
    await prisma.action.update({ where: { id: a.id }, data: { actionFate: "BucketList" } });
    await answer(ctx, s.id, a.id, d(1), "partly");
    expect((await prisma.action.findUniqueOrThrow({ where: { id: a.id } })).actionFate).toBe("BucketList");
  });

  it("refuses a follow-up that doesn't fit its answer", async () => {
    const { user, ctx } = await setup(d(0));
    const s = await startSession(prisma, ctx, d(3));
    const a = await makeAction(user.id, d(1));
    const msg = "That follow-up doesn't fit that answer.";
    await expect(answer(ctx, s.id, a.id, d(1), "happened", { followUp: "letGo" })).rejects.toThrow(msg);
    await expect(answer(ctx, s.id, a.id, d(1), "partly", { followUp: "setAside" })).rejects.toThrow(msg);
    await expect(answer(ctx, s.id, a.id, d(1), "noLongerMatters", { followUp: "moved", moveToKey: d(5) })).rejects.toThrow(msg);
    await expect(answer(ctx, s.id, a.id, d(1), "didntHappen", { followUp: "moved" })).rejects.toThrow(msg);
    await expect(answer(ctx, s.id, a.id, d(1), "didntHappen", { moveToKey: d(5) })).rejects.toThrow(msg);
    expect(await prisma.dayRecord.count()).toBe(0);
  });

  it("a day outside the shown days, or an action not asked about, answers Not found", async () => {
    const { user, ctx } = await setup(d(0));
    const s = await startSession(prisma, ctx, d(3));
    const a = await makeAction(user.id, d(1));
    const dontAsk = await makeAction(user.id, d(1), { reviewSetting: "dontAsk" });
    await expect(answer(ctx, s.id, a.id, d(7), "happened")).rejects.toThrow("Not found");
    await expect(answer(ctx, s.id, a.id, d(2), "happened")).rejects.toThrow("Not found"); // not planned there
    await expect(answer(ctx, s.id, dontAsk.id, d(1), "happened")).rejects.toThrow("Not found");
  });
});

describe("confirm, complete, skip (AC-32, AC-38, AC-39)", () => {
  it("Confirm these records happened on every pre-filled item, and sets done", async () => {
    const { user, ctx } = await setup(d(0));
    const a = await makeAction(user.id, d(1));
    const b = await makeAction(user.id, d(2));
    for (const [x, k] of [[a, d(1)], [b, d(2)]] as const) {
      await prisma.dayRecord.create({ data: { actionId: x.id, userId: user.id, dateKey: k, crossedAt: new Date() } });
    }
    const s = await startSession(prisma, ctx, d(3));
    await confirmCrossed(prisma, ctx, s.id);
    for (const [x, k] of [[a, d(1)], [b, d(2)]] as const) {
      const rec = await prisma.dayRecord.findUniqueOrThrow({ where: { actionId_dateKey: { actionId: x.id, dateKey: k } } });
      expect(rec).toMatchObject({ answer: "happened", answerSessionId: s.id });
      expect((await prisma.action.findUniqueOrThrow({ where: { id: x.id } })).done).toBe(true);
    }
    expect((await prisma.rhythmSession.findUniqueOrThrow({ where: { id: s.id } })).lookBackFinishedAt).toBeNull();
  });

  it("completing records only still-pre-filled crossed items, sets the finish time once, and leaves the rest unanswered", async () => {
    const { user, ctx } = await setup(d(0));
    const prefilled = await makeAction(user.id, d(1));
    const changed = await makeAction(user.id, d(1));
    const untouched = await makeAction(user.id, d(1));
    for (const x of [prefilled, changed]) {
      await prisma.dayRecord.create({ data: { actionId: x.id, userId: user.id, dateKey: d(1), crossedAt: new Date() } });
    }
    const s = await startSession(prisma, ctx, d(3));
    await answer(ctx, s.id, changed.id, d(1), "didntHappen");
    await completeLookBack(prisma, ctx, s.id);
    const first = (await prisma.rhythmSession.findUniqueOrThrow({ where: { id: s.id } })).lookBackFinishedAt;
    expect(first).not.toBeNull();
    await completeLookBack(prisma, ctx, s.id);
    expect((await prisma.rhythmSession.findUniqueOrThrow({ where: { id: s.id } })).lookBackFinishedAt).toEqual(first);

    const rec = (id: string) => prisma.dayRecord.findUnique({ where: { actionId_dateKey: { actionId: id, dateKey: d(1) } } });
    expect((await rec(prefilled.id))?.answer).toBe("happened");
    expect((await rec(changed.id))?.answer).toBe("didntHappen"); // the person's own answer stays
    expect(await rec(untouched.id)).toBeNull();
    expect((await prisma.action.findUniqueOrThrow({ where: { id: changed.id } })).done).toBe(false);

    // Skipped items stay on their day and a later session doesn't ask again.
    expect((await prisma.action.findUniqueOrThrow({ where: { id: untouched.id } })).tbd).toEqual(at(d(1)));
    await prisma.rhythmSession.update({ where: { id: s.id }, data: { completedAt: new Date(), openForUserId: null } });
    const next = await startSession(prisma, ctx, d(9));
    expect(next.lookBackFromKey).toBe(d(3));
    expect(ids(next)).toEqual([]);
  });

  it("an answer after the session is finished is refused", async () => {
    const { user, ctx } = await setup(d(0));
    const s = await startSession(prisma, ctx, d(3));
    const a = await makeAction(user.id, d(1));
    await prisma.rhythmSession.update({ where: { id: s.id }, data: { completedAt: new Date(), openForUserId: null } });
    const fin = "This session is finished.";
    await expect(answer(ctx, s.id, a.id, d(1), "happened")).rejects.toThrow(fin);
    await expect(confirmCrossed(prisma, ctx, s.id)).rejects.toThrow(fin);
    await expect(completeLookBack(prisma, ctx, s.id)).rejects.toThrow(fin);
    await expect(setDontAsk(prisma, ctx, s.id, a.id, true, d(3))).rejects.toThrow(fin);
    await expect(setGapChoice(prisma, ctx, s.id, "fillIn")).rejects.toThrow(fin);
  });
});

describe("setDontAsk (AC-37, J3.9)", () => {
  it("sets the action, its source and every occurrence after today; the undo reverses them", async () => {
    const { user, ctx } = await setup(d(0));
    const routine = await prisma.routine.create({ data: { title: "Stretch", userId: user.id } });
    const mk = (day: string) =>
      makeAction(user.id, null, { isGathered: true, forDate: at(day), sourceType: "routine", sourceId: routine.id });
    const yesterday = await mk(d(1));
    const today = await mk(d(3));
    const later = await mk(d(4));
    const latest = await mk(d(6));
    const other = await makeAction(user.id, d(4));
    const s = await startSession(prisma, ctx, d(3));

    await setDontAsk(prisma, ctx, s.id, yesterday.id, true, d(3));
    const setting = async (id: string) => (await prisma.action.findUniqueOrThrow({ where: { id } })).reviewSetting;
    expect((await prisma.routine.findUniqueOrThrow({ where: { id: routine.id } })).reviewSetting).toBe("dontAsk");
    expect([await setting(yesterday.id), await setting(today.id), await setting(later.id), await setting(latest.id), await setting(other.id)])
      .toEqual(["dontAsk", "ask", "dontAsk", "dontAsk", "ask"]);
    expect(ids(await rhythmSession(prisma, user.id, d(3)))).toEqual([]); // leaves the view at once

    await setDontAsk(prisma, ctx, s.id, yesterday.id, false, d(3));
    expect((await prisma.routine.findUniqueOrThrow({ where: { id: routine.id } })).reviewSetting).toBe("ask");
    expect([await setting(yesterday.id), await setting(later.id), await setting(latest.id)]).toEqual(["ask", "ask", "ask"]);
    expect(ids(await rhythmSession(prisma, user.id, d(3)))).toEqual([yesterday.id]);
  });

  it("a plain action sets only itself; a justToKnow neighbour is left alone", async () => {
    const { user, ctx } = await setup(d(0));
    const s = await startSession(prisma, ctx, d(3));
    const a = await makeAction(user.id, d(1));
    const j = await makeAction(user.id, d(1), { reviewSetting: "justToKnow" });
    await setDontAsk(prisma, ctx, s.id, a.id, true, d(3));
    await setDontAsk(prisma, ctx, s.id, j.id, true, d(3));
    expect((await prisma.action.findUniqueOrThrow({ where: { id: a.id } })).reviewSetting).toBe("dontAsk");
    expect((await prisma.action.findUniqueOrThrow({ where: { id: j.id } })).reviewSetting).toBe("justToKnow");
  });
});

describe("the gap (AC-49, AC-50, AC-57; J4.3 to J4.6)", () => {
  async function gapSetup() {
    const { user, ctx } = await setup(d(0), 3);
    const first = await makeAction(user.id, d(0));
    first.title = "First day";
    await prisma.action.update({ where: { id: first.id }, data: { title: "First day" } });
    await makeAction(user.id, d(0), { reviewSetting: "dontAsk" });
    const mid = await makeAction(user.id, d(5));
    const recent = await makeAction(user.id, d(12));
    const view = await startSession(prisma, ctx, d(15));
    return { user, ctx, first, mid, recent, view };
  }

  it("the range is the whole stretch and the block is the days before today minus spacing", async () => {
    const { view, recent } = await gapSetup();
    expect(view.lookBackFromKey).toBe(d(0));
    expect(view.lookBackToKey).toBe(d(14));
    expect(view.gap).toEqual({ fromKey: d(0), toKey: d(11) }); // 15 - 3 - 1
    expect(view.gapChoice).toBeNull();
    expect(ids(view)).toEqual([recent.id]); // gap days are not shown until Fill in
  });

  it("spacing moves the block's end; a range wholly inside the spacing has no block", async () => {
    const { ctx } = await setup(d(10), 3);
    expect((await startSession(prisma, ctx, d(15))).gap).toEqual({ fromKey: d(10), toKey: d(11) });
    await prisma.rhythmSession.deleteMany();
    await prisma.rhythmState.update({ where: { userId: ctx.user.id }, data: { spacingDays: 7 } });
    expect((await startSession(prisma, ctx, d(15))).gap).toBeNull();
  });

  it("Not tracked stores the gap with its dates, this session and the first day's ask-me items; Fill in and null delete it", async () => {
    const { user, ctx, first, mid, view } = await gapSetup();
    await setGapChoice(prisma, ctx, view.id, "notTracked");
    const gap = await prisma.rhythmGap.findUniqueOrThrow({ where: { sessionId: view.id } });
    expect(gap).toMatchObject({ fromKey: d(0), toKey: d(11), userId: user.id });
    expect(JSON.parse(gap.plannedItems)).toEqual([{ id: first.id, title: "First day" }]);
    expect((await rhythmSession(prisma, user.id, d(15)))?.gapChoice).toBe("notTracked");
    await setGapChoice(prisma, ctx, view.id, "notTracked"); // idempotent: still one row
    expect(await prisma.rhythmGap.count()).toBe(1);

    await setGapChoice(prisma, ctx, view.id, "fillIn");
    expect(await prisma.rhythmGap.count()).toBe(0);
    const filled = await rhythmSession(prisma, user.id, d(15));
    expect(filled?.gapChoice).toBe("fillIn");
    expect(ids(filled)).toContain(first.id);
    expect(ids(filled)).toContain(mid.id);

    await setGapChoice(prisma, ctx, view.id, "notTracked");
    await setGapChoice(prisma, ctx, view.id, null);
    expect(await prisma.rhythmGap.count()).toBe(0);
    expect((await rhythmSession(prisma, user.id, d(15)))?.gapChoice).toBeNull();
  });

  it("with Fill in, a gap day can be answered; without it, Not found", async () => {
    const { ctx, first, view } = await gapSetup();
    // todayKey is the session's own day (d15): a key before it is refused (PD-8).
    await expect(answer(ctx, view.id, first.id, d(0), "happened", { todayKey: d(15) })).rejects.toThrow("Not found");
    await setGapChoice(prisma, ctx, view.id, "fillIn");
    await answer(ctx, view.id, first.id, d(0), "happened", { todayKey: d(15) });
  });

  it("the stored list is capped at 200, in day order", async () => {
    const { user, ctx } = await setup(d(0), 3);
    await prisma.action.createMany({
      data: Array.from({ length: 205 }, (_, i) => ({ title: `A${i}`, userId: user.id, tbd: at(d(0)), sortOrder: i })),
    });
    const s = await startSession(prisma, ctx, d(15));
    await setGapChoice(prisma, ctx, s.id, "notTracked");
    const gap = await prisma.rhythmGap.findUniqueOrThrow({ where: { sessionId: s.id } });
    const items = JSON.parse(gap.plannedItems);
    expect(items).toHaveLength(200);
    expect(items[0].title).toBe("A0");
    expect(items[199].title).toBe("A199");
  });

  it("a session with no gap refuses a gap choice but accepts null", async () => {
    const { ctx } = await setup(d(0));
    const s = await startSession(prisma, ctx, d(2));
    await expect(setGapChoice(prisma, ctx, s.id, "notTracked")).rejects.toThrow("Not found");
    await setGapChoice(prisma, ctx, s.id, null);
  });
});

describe("a second account is refused, and nothing is written (J5.7, AC-63)", () => {
  it("the query and all six mutations", async () => {
    const { user, ctx } = await setup(d(0));
    const s = await startSession(prisma, ctx, d(15));
    const a = await makeAction(user.id, d(13));
    await prisma.dayRecord.create({ data: { actionId: a.id, userId: user.id, dateKey: d(13), crossedAt: new Date() } });
    await setGapChoice(prisma, ctx, s.id, "notTracked");

    const intruder = await createTestUser({ email: "intruder@example.com" });
    const bad = makeCtx(intruder);
    const before = JSON.stringify({
      session: await prisma.rhythmSession.findMany(),
      records: await prisma.dayRecord.findMany(),
      actions: await prisma.action.findMany(),
      gaps: await prisma.rhythmGap.findMany(),
    });

    // The query reads the caller's own open session, and there is none: nothing of G's.
    expect(await rhythmSession(prisma, intruder.id, d(15))).toBeNull();
    // startSession starts the intruder's own session, never G's.
    const own = await startSession(prisma, bad, d(15));
    expect(own.id).not.toBe(s.id);
    await prisma.rhythmSession.delete({ where: { id: own.id } });
    await prisma.rhythmState.deleteMany({ where: { userId: intruder.id } });

    await expect(answerItem(prisma, bad, { sessionId: s.id, actionId: a.id, dateKey: d(13), answer: "happened", todayKey: d(15) })).rejects.toThrow("Not found");
    await expect(confirmCrossed(prisma, bad, s.id)).rejects.toThrow("Not found");
    await expect(completeLookBack(prisma, bad, s.id)).rejects.toThrow("Not found");
    await expect(setDontAsk(prisma, bad, s.id, a.id, true, d(15))).rejects.toThrow("Not found");
    await expect(setGapChoice(prisma, bad, s.id, "fillIn")).rejects.toThrow("Not found");

    // The intruder's own session, G's action and day.
    const mine = await startSession(prisma, bad, d(15));
    await expect(answerItem(prisma, bad, { sessionId: mine.id, actionId: a.id, dateKey: d(13), answer: "happened", todayKey: d(15) })).rejects.toThrow("Not found");
    await expect(setDontAsk(prisma, bad, mine.id, a.id, true, d(15))).rejects.toThrow("Not found");
    await prisma.rhythmSession.delete({ where: { id: mine.id } });
    await prisma.rhythmState.deleteMany({ where: { userId: intruder.id } });

    const after = JSON.stringify({
      session: await prisma.rhythmSession.findMany(),
      records: await prisma.dayRecord.findMany(),
      actions: await prisma.action.findMany(),
      gaps: await prisma.rhythmGap.findMany(),
    });
    expect(after).toBe(before);
  });

  it("the resolvers need a login", async () => {
    const q: any = queryResolvers;
    await expect(q.rhythmSession(null, { todayKey: d(1) }, { prisma })).rejects.toThrow("Unauthorized");
  });
});
