import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma, clearDb, createTestUser } from "../test/helpers";
import { dayList } from "../services/rhythm/dayList";

const DAY = "2025-06-10";

beforeEach(async () => {
  await clearDb();
});

afterAll(async () => {
  await prisma.$disconnect();
});

async function makeAction(userId: string, overrides: Record<string, unknown> = {}) {
  return prisma.action.create({
    data: {
      title: "Action",
      userId,
      tbd: new Date(DAY + "T00:00:00.000Z"),
      ...overrides,
    },
  });
}

describe("dayList", () => {
  it("lists tbd and gathered actions for the day, excluding fated ones", async () => {
    const user = await createTestUser();
    await makeAction(user.id, { title: "Plain" });
    await makeAction(user.id, {
      title: "Gathered",
      isGathered: true,
      tbd: null,
      forDate: new Date(DAY + "T00:00:00.000Z"),
      sourceType: "interval",
      sourceId: "fake-interval",
    });
    await makeAction(user.id, { title: "Fated", actionFate: "Backlog" });
    await makeAction(user.id, { title: "Another day", tbd: new Date("2025-06-11T00:00:00.000Z") });

    const list = await dayList(prisma, user.id, DAY);
    expect(list.map((i) => i.action.title).sort()).toEqual(["Gathered", "Plain"]);
  });

  // SR2: Action.project has no lazy-resolver fallback (unlike .tags and
  // .crossedPending) — it reads straight off what Prisma included, so
  // TodayRow's "project or source" slot needs it included here. Found at
  // SR2's e2e verify: the project title was silently absent from every row.
  it("includes each action's project, for the row's project-or-source slot", async () => {
    const user = await createTestUser();
    const project = await prisma.project.create({ data: { title: "Backend", userId: user.id } });
    await makeAction(user.id, { title: "Fix the bug", projectId: project.id });

    const list = await dayList(prisma, user.id, DAY);
    expect(list[0].action.project?.title).toBe("Backend");
  });

  it("another user's actions never appear", async () => {
    const user = await createTestUser();
    const other = await createTestUser({ email: "other@example.com" });
    await makeAction(user.id, { title: "Mine" });
    await makeAction(other.id, { title: "Theirs" });

    const list = await dayList(prisma, user.id, DAY);
    expect(list.map((i) => i.action.title)).toEqual(["Mine"]);
  });

  describe("order (spec §2.2 #8)", () => {
    it("orders timed items by start time, then sortOrder, then createdAt", async () => {
      const user = await createTestUser();
      // Deliberately created out of order, with sortOrder set against creation order.
      const late = await makeAction(user.id, { title: "09:00 second", startTimeOfDay: "09:00", sortOrder: 2000 });
      const early = await makeAction(user.id, { title: "09:00 first", startTimeOfDay: "09:00", sortOrder: 1000 });
      const noon = await makeAction(user.id, { title: "12:00", startTimeOfDay: "12:00" });
      void late;
      void early;
      void noon;

      const list = await dayList(prisma, user.id, DAY);
      expect(list.map((i) => i.action.title)).toEqual(["09:00 first", "09:00 second", "12:00"]);
    });

    it("puts untimed items under 'Any time', after every timed item", async () => {
      const user = await createTestUser();
      await makeAction(user.id, { title: "Untimed" });
      await makeAction(user.id, { title: "Timed", startTimeOfDay: "08:00" });

      const list = await dayList(prisma, user.id, DAY);
      expect(list.map((i) => i.action.title)).toEqual(["Timed", "Untimed"]);
    });

    it("breaks a tie with no sortOrder by creation order", async () => {
      const user = await createTestUser();
      const first = await makeAction(user.id, { title: "First created" });
      await new Promise((r) => setTimeout(r, 2));
      const second = await makeAction(user.id, { title: "Second created" });
      void first;
      void second;

      const list = await dayList(prisma, user.id, DAY);
      expect(list.map((i) => i.action.title)).toEqual(["First created", "Second created"]);
    });
  });

  describe("overlap (D-4)", () => {
    it("marks two timed rows with estimates that overlap", async () => {
      const user = await createTestUser();
      await makeAction(user.id, { title: "A", startTimeOfDay: "09:00", estimatedTimeMinutes: 60 });
      await makeAction(user.id, { title: "B", startTimeOfDay: "09:30", estimatedTimeMinutes: 30 });

      const list = await dayList(prisma, user.id, DAY);
      const byTitle = Object.fromEntries(list.map((i) => [i.action.title, i.overlaps]));
      expect(byTitle.A).toBe(true);
      expect(byTitle.B).toBe(true);
    });

    it("never marks a row with no estimate, even inside another row's span (D-4)", async () => {
      const user = await createTestUser();
      await makeAction(user.id, { title: "Spans the hour", startTimeOfDay: "09:00", estimatedTimeMinutes: 60 });
      await makeAction(user.id, { title: "No estimate", startTimeOfDay: "09:15", estimatedTimeMinutes: null });

      const list = await dayList(prisma, user.id, DAY);
      const byTitle = Object.fromEntries(list.map((i) => [i.action.title, i.overlaps]));
      expect(byTitle["Spans the hour"]).toBe(false);
      expect(byTitle["No estimate"]).toBe(false);
    });

    it("does not mark two timed rows that merely touch edges", async () => {
      const user = await createTestUser();
      await makeAction(user.id, { title: "A", startTimeOfDay: "09:00", estimatedTimeMinutes: 60 });
      await makeAction(user.id, { title: "B", startTimeOfDay: "10:00", estimatedTimeMinutes: 30 });

      const list = await dayList(prisma, user.id, DAY);
      expect(list.every((i) => !i.overlaps)).toBe(true);
    });
  });

  describe("crossed (read-only in SR0; SR1 writes it)", () => {
    it("reads crossed from a DayRecord's crossedAt", async () => {
      const user = await createTestUser();
      const action = await makeAction(user.id, { title: "Crossed" });
      await makeAction(user.id, { title: "Not crossed" });
      await prisma.dayRecord.create({
        data: { actionId: action.id, userId: user.id, dateKey: DAY, crossedAt: new Date() },
      });

      const list = await dayList(prisma, user.id, DAY);
      const byTitle = Object.fromEntries(list.map((i) => [i.action.title, i.crossed]));
      expect(byTitle.Crossed).toBe(true);
      expect(byTitle["Not crossed"]).toBe(false);
    });
  });

  it("refuses a malformed date key", async () => {
    const user = await createTestUser();
    await expect(dayList(prisma, user.id, "not-a-date")).rejects.toThrow("Date must be YYYY-MM-DD");
  });
});

describe("DayRecord cascades with its Action (D-10)", () => {
  // skills/planning.ts's clearFuturePlan hard-deletes undone future skill
  // actions on replan. Before this migration a DayRecord's FK would either
  // block that delete or be left dangling; `onDelete: Cascade` on
  // DayRecord.actionId means the delete now just takes the record with it.
  it("deleting an action removes its day record rather than failing or orphaning it", async () => {
    const user = await createTestUser();
    const action = await makeAction(user.id, { title: "Replanned" });
    const record = await prisma.dayRecord.create({
      data: { actionId: action.id, userId: user.id, dateKey: DAY, crossedAt: new Date() },
    });

    await prisma.action.delete({ where: { id: action.id } });

    const found = await prisma.dayRecord.findUnique({ where: { id: record.id } });
    expect(found).toBeNull();
  });
});
