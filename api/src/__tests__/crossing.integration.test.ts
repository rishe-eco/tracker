import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma, clearDb, createTestUser, makeCtx } from "../test/helpers";
import { attachCrossedPending, setCrossed } from "../services/rhythm/crossing";
import { queryResolvers } from "../graphql/resolvers/query";
import { gatheredActionKey } from "../services/actionGathering";

const TODAY = "2026-12-01";
const PAST = "2026-11-20";
const FUTURE = "2026-12-10";

beforeEach(async () => {
  await clearDb();
});

afterAll(async () => {
  await prisma.$disconnect();
});

async function makeAction(userId: string, overrides: Record<string, unknown> = {}) {
  return prisma.action.create({ data: { title: "Action", userId, ...overrides } });
}

function dateAt(key: string) {
  return new Date(key + "T00:00:00.000Z");
}

describe("setCrossed — crossing", () => {
  it("crosses an action already on today: no move, firstDueKey unchanged", async () => {
    const user = await createTestUser();
    const ctx = makeCtx(user);
    const action = await makeAction(user.id, { tbd: dateAt(TODAY), firstDueKey: TODAY });

    const { action: updated, moved } = await setCrossed(prisma, ctx, action.id, TODAY, true);
    expect(moved).toBe(false);
    expect(updated.tbd).toEqual(dateAt(TODAY));
    expect(updated.firstDueKey).toBe(TODAY);

    const record = await prisma.dayRecord.findUniqueOrThrow({
      where: { actionId_dateKey: { actionId: action.id, dateKey: TODAY } },
    });
    expect(record.crossedAt).not.toBeNull();
    expect(record.crossMoved).toBe(false);
    expect(record.movedFromKey).toBeNull();
  });

  it("crosses a future-dated action: moves to today, first-due unchanged (AC-19, AC-54)", async () => {
    const user = await createTestUser();
    const ctx = makeCtx(user);
    const action = await makeAction(user.id, { tbd: dateAt(FUTURE), firstDueKey: FUTURE });

    const { action: updated, moved } = await setCrossed(prisma, ctx, action.id, TODAY, true);
    expect(moved).toBe(true);
    expect(updated.tbd).toEqual(dateAt(TODAY));
    expect(updated.firstDueKey).toBe(FUTURE); // frozen, unchanged by the move

    const record = await prisma.dayRecord.findUniqueOrThrow({
      where: { actionId_dateKey: { actionId: action.id, dateKey: TODAY } },
    });
    expect(record.crossMoved).toBe(true);
    expect(record.movedFromKey).toBe(FUTURE);
  });

  it("crosses a past-dated action: moves to today, first-due unchanged (S6, AC-19)", async () => {
    const user = await createTestUser();
    const ctx = makeCtx(user);
    const action = await makeAction(user.id, { tbd: dateAt(PAST), firstDueKey: PAST });

    const { action: updated, moved } = await setCrossed(prisma, ctx, action.id, TODAY, true);
    expect(moved).toBe(true);
    expect(updated.tbd).toEqual(dateAt(TODAY));
    expect(updated.firstDueKey).toBe(PAST);

    const record = await prisma.dayRecord.findUniqueOrThrow({
      where: { actionId_dateKey: { actionId: action.id, dateKey: TODAY } },
    });
    expect(record.movedFromKey).toBe(PAST);
  });

  it("crosses an undated action: placed on today, movedFromKey null, firstDueKey set to today (AC-19)", async () => {
    const user = await createTestUser();
    const ctx = makeCtx(user);
    const action = await makeAction(user.id, { tbd: null, firstDueKey: null });

    const { action: updated, moved } = await setCrossed(prisma, ctx, action.id, TODAY, true);
    expect(moved).toBe(true);
    expect(updated.tbd).toEqual(dateAt(TODAY));
    expect(updated.firstDueKey).toBe(TODAY);

    const record = await prisma.dayRecord.findUniqueOrThrow({
      where: { actionId_dateKey: { actionId: action.id, dateKey: TODAY } },
    });
    expect(record.crossMoved).toBe(true);
    expect(record.movedFromKey).toBeNull();
  });

  it("a repeat cross of an already-moved action keeps its provenance, so uncross still restores (AC-18)", async () => {
    const user = await createTestUser();
    const ctx = makeCtx(user);
    const action = await makeAction(user.id, { tbd: dateAt(FUTURE), firstDueKey: FUTURE });

    // First cross moves FUTURE -> TODAY and records the move.
    await setCrossed(prisma, ctx, action.id, TODAY, true);
    // A second cross on the same day (now already on today, moved=false) must
    // not wipe crossMoved/movedFromKey.
    const { moved } = await setCrossed(prisma, ctx, action.id, TODAY, true);
    expect(moved).toBe(false);
    const record = await prisma.dayRecord.findUniqueOrThrow({
      where: { actionId_dateKey: { actionId: action.id, dateKey: TODAY } },
    });
    expect(record.crossMoved).toBe(true);
    expect(record.movedFromKey).toBe(FUTURE);

    // Uncrossing now still restores the original future date.
    const { action: restored } = await setCrossed(prisma, ctx, action.id, TODAY, false);
    expect(restored.tbd).toEqual(dateAt(FUTURE));
  });

  it("moves a gathered occurrence by forDate, never tbd", async () => {
    const user = await createTestUser();
    const ctx = makeCtx(user);
    const interval = await prisma.interval.create({
      data: { title: "Daily", estimatedTimeMinutes: 15, userId: user.id },
    });
    const action = await makeAction(user.id, {
      isGathered: true,
      tbd: null,
      forDate: dateAt(FUTURE),
      firstDueKey: FUTURE,
      sourceType: "interval",
      sourceId: interval.id,
    });

    const { action: updated, moved } = await setCrossed(prisma, ctx, action.id, TODAY, true);
    expect(moved).toBe(true);
    expect(updated.forDate).toEqual(dateAt(TODAY));
    expect(updated.tbd).toBeNull();
    expect(updated.firstDueKey).toBe(FUTURE);
  });

  // Re-review item 8.
  it("freezes a legacy gathered row's gatherKey before a crossing moves it", async () => {
    const user = await createTestUser();
    const ctx = makeCtx(user);
    const interval = await prisma.interval.create({
      data: { title: "Daily", estimatedTimeMinutes: 15, userId: user.id },
    });
    const action = await makeAction(user.id, {
      isGathered: true,
      tbd: null,
      forDate: dateAt(FUTURE),
      startTimeOfDay: "09:00",
      sourceType: "interval",
      sourceId: interval.id,
      gatherKey: null,
    });
    const before = gatheredActionKey(action);

    const { action: updated } = await setCrossed(prisma, ctx, action.id, TODAY, true);
    expect(updated.forDate).toEqual(dateAt(TODAY));
    expect(updated.gatherKey).toBe(before);
  });

  it("never touches done", async () => {
    const user = await createTestUser();
    const ctx = makeCtx(user);
    const action = await makeAction(user.id, { tbd: dateAt(FUTURE), done: true });
    const { action: updated } = await setCrossed(prisma, ctx, action.id, TODAY, true);
    expect(updated.done).toBe(true);

    const other = await makeAction(user.id, { tbd: dateAt(FUTURE), done: false });
    const { action: updatedOther } = await setCrossed(prisma, ctx, other.id, TODAY, true);
    expect(updatedOther.done).toBe(false);
  });
});

describe("setCrossed — uncrossing", () => {
  it("restores a date the crossing moved from, on the same day", async () => {
    const user = await createTestUser();
    const ctx = makeCtx(user);
    const action = await makeAction(user.id, { tbd: dateAt(FUTURE), firstDueKey: FUTURE });
    await setCrossed(prisma, ctx, action.id, TODAY, true);

    const { action: restored, moved } = await setCrossed(prisma, ctx, action.id, TODAY, false);
    expect(moved).toBe(false);
    expect(restored.tbd).toEqual(dateAt(FUTURE));
    expect(restored.firstDueKey).toBe(FUTURE); // the freeze itself is never undone

    const record = await prisma.dayRecord.findUnique({
      where: { actionId_dateKey: { actionId: action.id, dateKey: TODAY } },
    });
    expect(record).toBeNull(); // no answer yet — the record is dropped, not kept crossedAt:null
  });

  it("restores no date, on the same day", async () => {
    const user = await createTestUser();
    const ctx = makeCtx(user);
    const action = await makeAction(user.id, { tbd: null });
    await setCrossed(prisma, ctx, action.id, TODAY, true);

    const { action: restored } = await setCrossed(prisma, ctx, action.id, TODAY, false);
    expect(restored.tbd).toBeNull();
  });

  // Re-review item 1: the open crossing from an earlier day must be clearable
  // on a later day, or crossedPending stays true and the control is dead.
  it("a later day's uncross clears the earlier open crossing without restoring the date", async () => {
    const user = await createTestUser();
    const ctx = makeCtx(user);
    const action = await makeAction(user.id, { tbd: dateAt(FUTURE), firstDueKey: FUTURE });
    await setCrossed(prisma, ctx, action.id, TODAY, true);

    const laterKey = "2026-12-02";
    const { action: after, moved } = await setCrossed(prisma, ctx, action.id, laterKey, false);
    expect(moved).toBe(false);
    expect(after.tbd).toEqual(dateAt(TODAY)); // not restored: it stays where the crossing left it

    const records = await prisma.dayRecord.findMany({ where: { actionId: action.id } });
    expect(records).toHaveLength(0);
    const rows = [{ id: action.id, done: false }];
    await attachCrossedPending(prisma, rows as any);
    expect((rows[0] as any).crossedPending).toBe(false);
  });

  it("a later day's uncross keeps an earlier record that holds an answer", async () => {
    const user = await createTestUser();
    const ctx = makeCtx(user);
    const action = await makeAction(user.id, { tbd: dateAt(TODAY) });
    await prisma.dayRecord.create({
      data: { actionId: action.id, userId: user.id, dateKey: TODAY, crossedAt: new Date(), answer: "didntHappen" },
    });
    await setCrossed(prisma, ctx, action.id, "2026-12-02", false);
    const records = await prisma.dayRecord.findMany({ where: { actionId: action.id } });
    expect(records).toHaveLength(1);
  });

  // Re-review item 2.
  it("uncross does not restore the old date once the item was moved since", async () => {
    const user = await createTestUser();
    const ctx = makeCtx(user);
    const action = await makeAction(user.id, { tbd: dateAt(FUTURE), firstDueKey: FUTURE });
    await setCrossed(prisma, ctx, action.id, TODAY, true);
    // Moved again, away from the day the crossing put it on.
    const elsewhere = "2026-12-05";
    await prisma.action.update({ where: { id: action.id }, data: { tbd: dateAt(elsewhere) } });

    const { action: after } = await setCrossed(prisma, ctx, action.id, TODAY, false);
    expect(after.tbd).toEqual(dateAt(elsewhere));
  });

  // Re-review item 3.
  it("concurrent crosses and uncrosses of one action never throw", async () => {
    const user = await createTestUser();
    const ctx = makeCtx(user);
    const action = await makeAction(user.id, { tbd: dateAt(FUTURE), firstDueKey: FUTURE });
    const calls = Array.from({ length: 40 }, (_, i) => setCrossed(prisma, ctx, action.id, TODAY, i % 5 !== 4));
    const results = await Promise.allSettled(calls);
    expect(results.filter((r) => r.status === "rejected")).toEqual([]);
    const records = await prisma.dayRecord.findMany({ where: { actionId: action.id } });
    expect(records.length).toBeLessThanOrEqual(1);
  });

  it("uncrossing something never crossed is a no-op", async () => {
    const user = await createTestUser();
    const ctx = makeCtx(user);
    const action = await makeAction(user.id, { tbd: dateAt(TODAY) });
    const { action: unchanged, moved } = await setCrossed(prisma, ctx, action.id, TODAY, false);
    expect(moved).toBe(false);
    expect(unchanged.tbd).toEqual(dateAt(TODAY));
  });
});

describe("setCrossed — refusals (PD-19, convention 1)", () => {
  it("refuses a 'just to know' item", async () => {
    const user = await createTestUser();
    const ctx = makeCtx(user);
    const action = await makeAction(user.id, { reviewSetting: "justToKnow" });
    await expect(setCrossed(prisma, ctx, action.id, TODAY, true)).rejects.toThrow(
      `A "just to know" item can't be crossed out.`
    );
  });

  it("refuses a fated item", async () => {
    const user = await createTestUser();
    const ctx = makeCtx(user);
    const action = await makeAction(user.id, { actionFate: "Backlog" });
    await expect(setCrossed(prisma, ctx, action.id, TODAY, true)).rejects.toThrow("That item is set aside.");
  });

  it("refuses an uncross on a fated item too", async () => {
    const user = await createTestUser();
    const ctx = makeCtx(user);
    const action = await makeAction(user.id, { actionFate: "PassedArchived" });
    await expect(setCrossed(prisma, ctx, action.id, TODAY, false)).rejects.toThrow("That item is set aside.");
  });

  it("refuses a stranger's action as Not found", async () => {
    const user = await createTestUser();
    const stranger = await createTestUser({ email: "stranger@example.com" });
    const ctx = makeCtx(user);
    const theirs = await makeAction(stranger.id, {});
    await expect(setCrossed(prisma, ctx, theirs.id, TODAY, true)).rejects.toThrow("Not found");
  });

  it("refuses a missing action as Not found", async () => {
    const user = await createTestUser();
    const ctx = makeCtx(user);
    await expect(setCrossed(prisma, ctx, "missing-id", TODAY, true)).rejects.toThrow("Not found");
  });

  it("refuses a malformed date key", async () => {
    const user = await createTestUser();
    const ctx = makeCtx(user);
    const action = await makeAction(user.id, {});
    await expect(setCrossed(prisma, ctx, action.id, "12/01/2026", true)).rejects.toThrow(
      "Date must be YYYY-MM-DD"
    );
  });
});

describe("attachCrossedPending (AC-75)", () => {
  // Re-review item 7: the actions list is batched, not one query per row.
  it("the actions query sets crossedPending on every row itself", async () => {
    const user = await createTestUser();
    const ctx = makeCtx(user);
    const crossed = await makeAction(user.id, { tbd: dateAt(TODAY) });
    await makeAction(user.id, { tbd: dateAt(TODAY) });
    await setCrossed(prisma, ctx, crossed.id, TODAY, true);

    const rows: any[] = await (queryResolvers as any).actions(null, {}, ctx);
    expect(rows).toHaveLength(2);
    // Set on the row by the batch, so the type resolver never queries per row.
    expect(rows.every((r) => typeof r.crossedPending === "boolean")).toBe(true);
    expect(rows.find((r) => r.id === crossed.id).crossedPending).toBe(true);
  });

  it("is true only for a crossed, unanswered, not-done action", async () => {
    const user = await createTestUser();
    const ctx = makeCtx(user);
    const crossed = await makeAction(user.id, { tbd: dateAt(TODAY) });
    const untouched = await makeAction(user.id, { tbd: dateAt(TODAY) });
    const doneToo = await makeAction(user.id, { tbd: dateAt(TODAY), done: true });
    await setCrossed(prisma, ctx, crossed.id, TODAY, true);
    // crossedAt only ever lands on a record for the action's owner; mark this
    // one crossed too, directly, to prove `done` wins over a crossed record.
    await prisma.dayRecord.create({
      data: { actionId: doneToo.id, userId: user.id, dateKey: TODAY, crossedAt: new Date() },
    });

    const rows = [crossed, untouched, doneToo].map((a) => ({ id: a.id, done: a.done }));
    await attachCrossedPending(prisma, rows as any);
    const byId = Object.fromEntries(rows.map((r: any) => [r.id, r.crossedPending]));
    expect(byId[crossed.id]).toBe(true);
    expect(byId[untouched.id]).toBe(false);
    expect(byId[doneToo.id]).toBe(false);
  });
});
