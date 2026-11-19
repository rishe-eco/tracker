import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma, clearDb, createTestUser, makeCtx } from "../test/helpers";
import { orderDay } from "../services/rhythm/dayList";

const DAY = "2025-06-10";

beforeEach(async () => {
  await clearDb();
});

afterAll(async () => {
  await prisma.$disconnect();
});

async function makeAction(userId: string, overrides: Record<string, unknown> = {}) {
  return prisma.action.create({
    data: { title: "Action", userId, tbd: new Date(DAY + "T00:00:00.000Z"), ...overrides },
  });
}

describe("orderDay", () => {
  it("writes 1000, 2000, … in the order given, within one start time", async () => {
    const user = await createTestUser();
    const ctx = makeCtx(user);
    const a = await makeAction(user.id, { title: "A", startTimeOfDay: "09:00" });
    const b = await makeAction(user.id, { title: "B", startTimeOfDay: "09:00" });
    const c = await makeAction(user.id, { title: "C", startTimeOfDay: "09:00" });

    await orderDay(prisma, ctx, DAY, [c.id, a.id, b.id]);

    const [ra, rb, rc] = await Promise.all([
      prisma.action.findUniqueOrThrow({ where: { id: a.id } }),
      prisma.action.findUniqueOrThrow({ where: { id: b.id } }),
      prisma.action.findUniqueOrThrow({ where: { id: c.id } }),
    ]);
    expect(rc.sortOrder).toBe(1000);
    expect(ra.sortOrder).toBe(2000);
    expect(rb.sortOrder).toBe(3000);
  });

  it("orders the untimed ('Any time') group the same way", async () => {
    const user = await createTestUser();
    const ctx = makeCtx(user);
    const a = await makeAction(user.id, { title: "A" });
    const b = await makeAction(user.id, { title: "B" });

    await orderDay(prisma, ctx, DAY, [b.id, a.id]);

    const rb = await prisma.action.findUniqueOrThrow({ where: { id: b.id } });
    const ra = await prisma.action.findUniqueOrThrow({ where: { id: a.id } });
    expect(rb.sortOrder).toBe(1000);
    expect(ra.sortOrder).toBe(2000);
  });

  it("also writes the order onto a gathered row's interval source (spec §2.2 #8)", async () => {
    const user = await createTestUser();
    const ctx = makeCtx(user);
    const interval = await prisma.interval.create({
      data: { title: "Daily", estimatedTimeMinutes: 15, userId: user.id },
    });
    const a = await makeAction(user.id, {
      title: "Gathered",
      isGathered: true,
      tbd: null,
      forDate: new Date(DAY + "T00:00:00.000Z"),
      sourceType: "interval",
      sourceId: interval.id,
      startTimeOfDay: "09:00",
    });
    const b = await makeAction(user.id, { title: "Plain", startTimeOfDay: "09:00" });

    await orderDay(prisma, ctx, DAY, [a.id, b.id]);

    const updatedInterval = await prisma.interval.findUniqueOrThrow({ where: { id: interval.id } });
    expect(updatedInterval.sortOrder).toBe(1000);
  });

  it("refuses ids that span more than one start time", async () => {
    const user = await createTestUser();
    const ctx = makeCtx(user);
    const a = await makeAction(user.id, { title: "A", startTimeOfDay: "09:00" });
    const b = await makeAction(user.id, { title: "B", startTimeOfDay: "10:00" });

    await expect(orderDay(prisma, ctx, DAY, [a.id, b.id])).rejects.toThrow("Order applies within one start time.");
  });

  it("refuses mixing a timed and an untimed action", async () => {
    const user = await createTestUser();
    const ctx = makeCtx(user);
    const a = await makeAction(user.id, { title: "Timed", startTimeOfDay: "09:00" });
    const b = await makeAction(user.id, { title: "Untimed" });

    await expect(orderDay(prisma, ctx, DAY, [a.id, b.id])).rejects.toThrow("Order applies within one start time.");
  });

  it("refuses an id not planned on dateKey", async () => {
    const user = await createTestUser();
    const ctx = makeCtx(user);
    const today = await makeAction(user.id, { title: "Today" });
    const otherDay = await makeAction(user.id, { title: "Tomorrow", tbd: new Date("2025-06-11T00:00:00.000Z") });

    await expect(orderDay(prisma, ctx, DAY, [today.id, otherDay.id])).rejects.toThrow(
      "Order applies within one start time."
    );
  });

  it("refuses a malformed date key", async () => {
    const user = await createTestUser();
    const ctx = makeCtx(user);
    const a = await makeAction(user.id, { title: "A" });
    await expect(orderDay(prisma, ctx, "06/10/2025", [a.id])).rejects.toThrow("Date must be YYYY-MM-DD");
  });

  it("refuses a stranger's action as Not found", async () => {
    const user = await createTestUser();
    const stranger = await createTestUser({ email: "stranger@example.com" });
    const ctx = makeCtx(user);
    const theirs = await makeAction(stranger.id, { title: "Not yours" });

    await expect(orderDay(prisma, ctx, DAY, [theirs.id])).rejects.toThrow("Not found");
  });

  it("is a no-op on an empty list", async () => {
    const user = await createTestUser();
    const ctx = makeCtx(user);
    await expect(orderDay(prisma, ctx, DAY, [])).resolves.toBeUndefined();
  });
});
