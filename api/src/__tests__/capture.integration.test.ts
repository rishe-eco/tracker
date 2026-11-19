import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma, clearDb, createTestUser, makeCtx } from "../test/helpers";
import { captureAction } from "../services/rhythm/capture";
import { mutationResolvers } from "../graphql/resolvers/mutations";

const TODAY = "2026-12-01";

beforeEach(async () => {
  await clearDb();
});

afterAll(async () => {
  await prisma.$disconnect();
});

const at = (key: string) => new Date(key + "T00:00:00.000Z");

describe("captureAction", () => {
  it("saves with only a title, on today, ask me, standalone (AC-24)", async () => {
    const user = await createTestUser();
    const action = await captureAction(prisma, makeCtx(user), { title: "  Call the plumber  ", todayKey: TODAY });
    expect(action.title).toBe("Call the plumber");
    expect(action.userId).toBe(user.id);
    expect(action.tbd).toEqual(at(TODAY));
    expect(action.firstDueKey).toBe(TODAY);
    expect(action.reviewSetting).toBe("ask");
    expect(action.projectId).toBeNull();
    expect(action.isGathered).toBe(false);
    expect(action.done).toBe(false);
    expect(action.startTimeOfDay).toBeNull();
  });

  it("saves on a later day, with an optional time", async () => {
    const user = await createTestUser();
    const action = await captureAction(prisma, makeCtx(user), {
      title: "Dentist",
      todayKey: TODAY,
      dateKey: "2026-12-04",
      startTimeOfDay: "09:30",
    });
    expect(action.tbd).toEqual(at("2026-12-04"));
    expect(action.firstDueKey).toBe("2026-12-04");
    expect(action.startTimeOfDay).toBe("09:30");
  });

  it("a dateKey of today itself is allowed", async () => {
    const user = await createTestUser();
    const action = await captureAction(prisma, makeCtx(user), { title: "x", todayKey: TODAY, dateKey: TODAY });
    expect(action.tbd).toEqual(at(TODAY));
  });

  it("saves with no date: no tbd, no firstDueKey (AC-24)", async () => {
    const user = await createTestUser();
    const action = await captureAction(prisma, makeCtx(user), { title: "Someday", todayKey: TODAY, noDate: true });
    expect(action.tbd).toBeNull();
    expect(action.firstDueKey).toBeNull();
  });

  it("drops a time when there is no date", async () => {
    const user = await createTestUser();
    const action = await captureAction(prisma, makeCtx(user), {
      title: "Someday",
      todayKey: TODAY,
      noDate: true,
      startTimeOfDay: "09:30",
    });
    expect(action.startTimeOfDay).toBeNull();
  });

  it("refuses a date before today (AC-71), and saves nothing", async () => {
    const user = await createTestUser();
    await expect(
      captureAction(prisma, makeCtx(user), { title: "Late", todayKey: TODAY, dateKey: "2026-11-30" })
    ).rejects.toThrow("Capture can't date an item before today.");
    expect(await prisma.action.count()).toBe(0);
  });

  it("refuses a date and no-date together", async () => {
    const user = await createTestUser();
    await expect(
      captureAction(prisma, makeCtx(user), { title: "Both", todayKey: TODAY, dateKey: TODAY, noDate: true })
    ).rejects.toThrow("Choose a day or no date, not both.");
    expect(await prisma.action.count()).toBe(0);
  });

  it("refuses a malformed or unreal date or time", async () => {
    const user = await createTestUser();
    const ctx = makeCtx(user);
    await expect(captureAction(prisma, ctx, { title: "x", todayKey: "12/01/2026" })).rejects.toThrow(
      "Date must be YYYY-MM-DD"
    );
    await expect(captureAction(prisma, ctx, { title: "x", todayKey: TODAY, dateKey: "2026-02-30" })).rejects.toThrow(
      "Date must be YYYY-MM-DD"
    );
    await expect(captureAction(prisma, ctx, { title: "x", todayKey: TODAY, startTimeOfDay: "9:30" })).rejects.toThrow(
      "Time must be HH:mm"
    );
  });

  it("title bounds: empty after trim is refused, 200 is kept, 201 is refused (AC-25)", async () => {
    const user = await createTestUser();
    const ctx = makeCtx(user);
    await expect(captureAction(prisma, ctx, { title: "   ", todayKey: TODAY })).rejects.toThrow(
      "A title needs at least one character."
    );
    await expect(captureAction(prisma, ctx, { title: "", todayKey: TODAY })).rejects.toThrow(
      "A title needs at least one character."
    );
    const ok = await captureAction(prisma, ctx, { title: "a".repeat(200), todayKey: TODAY });
    expect(ok.title).toHaveLength(200);
    await expect(captureAction(prisma, ctx, { title: "a".repeat(201), todayKey: TODAY })).rejects.toThrow(
      "A title can be at most 200 characters."
    );
    expect(await prisma.action.count()).toBe(1);
  });

  it("the mutation is behind auth and reachable as captureAction", async () => {
    const user = await createTestUser();
    const action = await mutationResolvers.captureAction(null, { title: "Via resolver", todayKey: TODAY }, makeCtx(user));
    expect(action.title).toBe("Via resolver");
    await expect(mutationResolvers.captureAction(null, { title: "x", todayKey: TODAY }, { prisma })).rejects.toThrow(
      "Unauthorized"
    );
  });

  // The card reads the plan's "a stranger's project refused" as addAction's own check.
  it("addAction still refuses a stranger's project", async () => {
    const user = await createTestUser();
    const stranger = await createTestUser({ email: "stranger@example.com" });
    const theirs = await mutationResolvers.addProject(null, { title: "Theirs" }, makeCtx(stranger));
    await expect(
      mutationResolvers.addAction(null, { title: "Sneaky", projectId: theirs.id }, makeCtx(user))
    ).rejects.toThrow("Not found");
  });
});
