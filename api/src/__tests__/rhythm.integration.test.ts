import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma, clearDb, createTestUser, makeCtx } from "../test/helpers";
import { ensureRhythm, rhythmStatus } from "../services/rhythm/rhythmState";
import { mutationResolvers } from "../graphql/resolvers/mutations";
import { queryResolvers } from "../graphql/resolvers/query";

const SWITCH = "2025-06-10";

beforeEach(async () => {
  await clearDb();
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe("ensureRhythm", () => {
  it("creates the state on first call: switch date = todayKey, spacing 3", async () => {
    const user = await createTestUser();
    const status = await ensureRhythm(prisma, user.id, SWITCH);
    expect(status.switchDateKey).toBe(SWITCH);
    expect(status.spacingDays).toBe(3);
    expect(status.state).toBe("first");

    const state = await prisma.rhythmState.findUnique({ where: { userId: user.id } });
    expect(state?.switchDateKey).toBe(SWITCH);
  });

  it("is idempotent — a second call never moves the switch date", async () => {
    const user = await createTestUser();
    await ensureRhythm(prisma, user.id, SWITCH);
    const second = await ensureRhythm(prisma, user.id, "2025-06-20");
    expect(second.switchDateKey).toBe(SWITCH); // unchanged, despite a later todayKey

    const rows = await prisma.rhythmState.findMany({ where: { userId: user.id } });
    expect(rows).toHaveLength(1);
  });

  // SR2: a find-then-create wasn't atomic, so two calls racing (StrictMode's
  // double mount effect, the card's own trap) could throw a unique-constraint
  // error on the second `create` — reachable from a real page load once a
  // client called this at all (SR2 is the first). `upsert` closes the race:
  // neither call throws, and exactly one row exists either way.
  it("two calls racing for the same user neither throws, and leave exactly one row (unique userId)", async () => {
    const user = await createTestUser();
    const [a, b] = await Promise.all([
      ensureRhythm(prisma, user.id, SWITCH),
      ensureRhythm(prisma, user.id, SWITCH),
    ]);
    expect(a.switchDateKey).toBe(SWITCH);
    expect(b.switchDateKey).toBe(SWITCH);
    const rows = await prisma.rhythmState.findMany({ where: { userId: user.id } });
    expect(rows).toHaveLength(1);
  });
});

describe("rhythmStatus — the session line's five forms (spec §4.1)", () => {
  it("'first': just switched, no session ever completed, none open", async () => {
    const user = await createTestUser();
    await ensureRhythm(prisma, user.id, SWITCH);
    const status = await rhythmStatus(prisma, user.id, SWITCH);
    expect(status.state).toBe("first");
    expect(status.nextDueKey).toBeNull();
    expect(status.inProgressSessionId).toBeNull();
  });

  it("before any ensureRhythm call, also reads as 'first'", async () => {
    const user = await createTestUser();
    const status = await rhythmStatus(prisma, user.id, SWITCH);
    expect(status.state).toBe("first");
    expect(status.switchDateKey).toBe(SWITCH); // today stands in — nothing stored yet
  });

  it("'next': a due date lies ahead of today", async () => {
    const user = await createTestUser();
    await ensureRhythm(prisma, user.id, SWITCH);
    await prisma.rhythmState.update({ where: { userId: user.id }, data: { nextDueKey: "2025-06-15" } });
    const status = await rhythmStatus(prisma, user.id, SWITCH);
    expect(status.state).toBe("next");
    expect(status.nextDueKey).toBe("2025-06-15");
  });

  it("'dueToday': the due date is today", async () => {
    const user = await createTestUser();
    await ensureRhythm(prisma, user.id, SWITCH);
    await prisma.rhythmState.update({ where: { userId: user.id }, data: { nextDueKey: SWITCH } });
    const status = await rhythmStatus(prisma, user.id, SWITCH);
    expect(status.state).toBe("dueToday");
  });

  it("'wasDue': the due date is in the past", async () => {
    const user = await createTestUser();
    await ensureRhythm(prisma, user.id, SWITCH);
    await prisma.rhythmState.update({ where: { userId: user.id }, data: { nextDueKey: "2025-06-01" } });
    const status = await rhythmStatus(prisma, user.id, "2025-06-10");
    expect(status.state).toBe("wasDue");
  });

  it("'inProgress': an open session exists, regardless of the due date", async () => {
    const user = await createTestUser();
    await ensureRhythm(prisma, user.id, SWITCH);
    const session = await prisma.rhythmSession.create({
      data: {
        userId: user.id,
        dateKey: SWITCH,
        lookBackFromKey: SWITCH,
        lookBackToKey: SWITCH,
        openForUserId: user.id,
      },
    });
    const status = await rhythmStatus(prisma, user.id, SWITCH);
    expect(status.state).toBe("inProgress");
    expect(status.inProgressSessionId).toBe(session.id);
  });

  it("a second user's open session never leaks into this one's status", async () => {
    const user = await createTestUser();
    const other = await createTestUser({ email: "other@example.com" });
    await ensureRhythm(prisma, user.id, SWITCH);
    await prisma.rhythmSession.create({
      data: {
        userId: other.id,
        dateKey: SWITCH,
        lookBackFromKey: SWITCH,
        lookBackToKey: SWITCH,
        openForUserId: other.id,
      },
    });
    const status = await rhythmStatus(prisma, user.id, SWITCH);
    expect(status.state).toBe("first");
  });

  it("refuses a malformed date key", async () => {
    const user = await createTestUser();
    await expect(rhythmStatus(prisma, user.id, "10-06-2025")).rejects.toThrow("Date must be YYYY-MM-DD");
  });
});

describe("GraphQL wiring", () => {
  it("Mutation.ensureRhythm and Query.rhythmStatus agree, through the resolvers", async () => {
    const user = await createTestUser();
    const ctx = makeCtx(user);
    const created = await mutationResolvers.ensureRhythm(null, { todayKey: SWITCH }, ctx);
    expect(created.switchDateKey).toBe(SWITCH);

    const read = await queryResolvers.rhythmStatus(null, { todayKey: SWITCH }, ctx);
    expect(read.state).toBe("first");
    expect(read.switchDateKey).toBe(SWITCH);
  });

  it("Query.dayList returns an item per planned action, via the resolver", async () => {
    const user = await createTestUser();
    const ctx = makeCtx(user);
    await mutationResolvers.addAction(null, { title: "Today's task", tbd: SWITCH + "T00:00:00.000Z" }, ctx);

    const list = await queryResolvers.dayList(null, { dateKey: SWITCH }, ctx);
    expect(list).toHaveLength(1);
    expect(list[0].action.title).toBe("Today's task");
    expect(list[0].crossed).toBe(false);
  });

  it("Mutation.orderDay refuses an unauthenticated caller the same way every other resolver does", async () => {
    await expect(mutationResolvers.orderDay(null, { dateKey: SWITCH, actionIds: [] }, { user: null, prisma })).rejects.toThrow(
      "Unauthorized"
    );
  });

  it("Mutation.runActionGathering accepts endDate and widens the horizon through the resolver", async () => {
    const user = await createTestUser();
    const ctx = makeCtx(user);
    await prisma.interval.create({
      data: {
        title: "Daily",
        estimatedTimeMinutes: 10,
        repeatValue: 1,
        repeatUnit: "day",
        userId: user.id,
        createdAt: new Date("2025-01-01T00:00:00.000Z"),
      },
    });
    const result = await mutationResolvers.runActionGathering(
      null,
      { todayDate: SWITCH, endDate: "2025-06-15" },
      ctx
    );
    expect(result.dateKeysProcessed).toHaveLength(6); // today through today+5
  });
});
