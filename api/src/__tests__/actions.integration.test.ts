import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma, clearDb, createTestUser, makeCtx } from "../test/helpers";
import { mutationResolvers } from "../graphql/resolvers/mutations";

beforeEach(async () => {
  await clearDb();
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe("addAction", () => {
  it("creates a standalone action", async () => {
    const user = await createTestUser();
    const ctx = makeCtx(user);
    const action = await mutationResolvers.addAction(null, { title: "Buy milk" }, ctx);
    expect(action.title).toBe("Buy milk");
    expect(action.userId).toBe(user.id);
    expect(action.done).toBe(false);
  });

  it("links action to an owned project", async () => {
    const user = await createTestUser();
    const ctx = makeCtx(user);
    const project = await mutationResolvers.addProject(null, { title: "Project A" }, ctx);
    const action = await mutationResolvers.addAction(null, { title: "Task 1", projectId: project.id }, ctx);
    expect(action.projectId).toBe(project.id);
  });

  it("saves a dated action with no estimate (session rhythm AC-26)", async () => {
    const user = await createTestUser();
    const ctx = makeCtx(user);
    const action = await mutationResolvers.addAction(
      null,
      { title: "Timed task", tbd: "2025-06-01T00:00:00.000Z" },
      ctx
    );
    expect(action.estimatedTimeMinutes).toBeNull();
    expect(action.tbd).toEqual(new Date("2025-06-01T00:00:00.000Z"));
  });

  it("still enforces the 0-1440 range when an estimate is given (session rhythm AC-26 narrows 'required', not the range)", async () => {
    const user = await createTestUser();
    const ctx = makeCtx(user);
    await expect(
      mutationResolvers.addAction(null, { title: "Too long", estimatedTimeMinutes: 1500 }, ctx)
    ).rejects.toThrow("between 0 and 1440");
  });

  it("sets firstDueKey to the date it is first due (session rhythm AC-54)", async () => {
    const user = await createTestUser();
    const ctx = makeCtx(user);
    const dated = await mutationResolvers.addAction(
      null,
      { title: "Dated", tbd: "2025-06-01T00:00:00.000Z" },
      ctx
    );
    expect(dated.firstDueKey).toBe("2025-06-01");

    const undated = await mutationResolvers.addAction(null, { title: "Undated" }, ctx);
    expect(undated.firstDueKey).toBeNull();
  });

  it("rejects linking to another user's project", async () => {
    const user1 = await createTestUser({ email: "u1@example.com" });
    const user2 = await createTestUser({ email: "u2@example.com" });
    const project = await mutationResolvers.addProject(null, { title: "P" }, makeCtx(user1));
    await expect(
      mutationResolvers.addAction(null, { title: "Steal", projectId: project.id }, makeCtx(user2))
    ).rejects.toThrow("Not found");
  });
});

describe("Time Themes: project tag init-from-project (build-plan.md Phase 3a)", () => {
  it("a new action under a tagged project carries those tags, and stays editable", async () => {
    const user = await createTestUser();
    const ctx = makeCtx(user);
    const tag = await mutationResolvers.createTag(null, { name: "creative", color: "amber" }, ctx);
    const project = await mutationResolvers.addProject(null, { title: "Q4 redesign" }, ctx);
    await mutationResolvers.setProjectTags(null, { projectId: project.id, tagIds: [tag.id] }, ctx);

    const action = await mutationResolvers.addAction(null, { title: "Draft nav", projectId: project.id }, ctx);
    expect(action.tags.map((t: any) => t.id)).toEqual([tag.id]);

    // Project-origin, not gathered: setActionTags still succeeds.
    const other = await mutationResolvers.createTag(null, { name: "deep-work", color: "indigo" }, ctx);
    const updated = await mutationResolvers.setActionTags(
      null,
      { actionId: action.id, tagIds: [other.id] },
      ctx
    );
    expect(updated.tags.map((t: any) => t.id)).toEqual([other.id]);
  });

  it("is a copy, not a live link — retagging the project afterward does not retro-propagate", async () => {
    const user = await createTestUser();
    const ctx = makeCtx(user);
    const tagA = await mutationResolvers.createTag(null, { name: "a", color: "indigo" }, ctx);
    const tagB = await mutationResolvers.createTag(null, { name: "b", color: "amber" }, ctx);
    const project = await mutationResolvers.addProject(null, { title: "P" }, ctx);
    await mutationResolvers.setProjectTags(null, { projectId: project.id, tagIds: [tagA.id] }, ctx);
    const action = await mutationResolvers.addAction(null, { title: "Existing", projectId: project.id }, ctx);
    expect(action.tags.map((t: any) => t.id)).toEqual([tagA.id]);

    await mutationResolvers.setProjectTags(null, { projectId: project.id, tagIds: [tagB.id] }, ctx);
    const unchanged = await prisma.action.findUnique({ where: { id: action.id }, include: { tags: true } });
    expect(unchanged!.tags.map((t) => t.id)).toEqual([tagA.id]);
  });

  it("a standalone action (no projectId) starts with no tags", async () => {
    const user = await createTestUser();
    const ctx = makeCtx(user);
    const action = await mutationResolvers.addAction(null, { title: "Call the accountant" }, ctx);
    expect(action.tags).toEqual([]);
  });
});

describe("updateAction", () => {
  it("updates the title", async () => {
    const user = await createTestUser();
    const ctx = makeCtx(user);
    const action = await mutationResolvers.addAction(null, { title: "Old" }, ctx);
    const updated = await mutationResolvers.updateAction(null, { id: action.id, title: "New" }, ctx);
    expect(updated.title).toBe("New");
  });

  it("rejects updating another user's action", async () => {
    const user1 = await createTestUser({ email: "u1@example.com" });
    const user2 = await createTestUser({ email: "u2@example.com" });
    const action = await mutationResolvers.addAction(null, { title: "Mine" }, makeCtx(user1));
    await expect(
      mutationResolvers.updateAction(null, { id: action.id, title: "Stolen" }, makeCtx(user2))
    ).rejects.toThrow("Not found");
  });

  it("ignores `done` (session rhythm PD-6, D-3): nothing but the look-back's answerItem flips it now", async () => {
    const user = await createTestUser();
    const ctx = makeCtx(user);
    const action = await mutationResolvers.addAction(null, { title: "Renamed on review day" }, ctx);
    // toggleAction is gone (SR1); done moves only through SR4's answerItem, so
    // the test sets it directly — the point here is updateAction's own refusal.
    await prisma.action.update({ where: { id: action.id }, data: { done: true } });
    const updated = await mutationResolvers.updateAction(
      null,
      { id: action.id, title: "Renamed", done: false },
      ctx
    );
    expect(updated.title).toBe("Renamed");
    expect(updated.done).toBe(true); // unchanged by the edit, despite done: false on the call
  });

  it("saves a dated action with no estimate, same as addAction (AC-26)", async () => {
    const user = await createTestUser();
    const ctx = makeCtx(user);
    const action = await mutationResolvers.addAction(null, { title: "Plain" }, ctx);
    const updated = await mutationResolvers.updateAction(
      null,
      { id: action.id, tbd: "2025-06-01T00:00:00.000Z" },
      ctx
    );
    expect(updated.estimatedTimeMinutes).toBeNull();
    expect(updated.tbd).toEqual(new Date("2025-06-01T00:00:00.000Z"));
  });

  it("sets firstDueKey the first time a date is added, and freezes it on every later move (AC-54)", async () => {
    const user = await createTestUser();
    const ctx = makeCtx(user);
    const action = await mutationResolvers.addAction(null, { title: "Undated" }, ctx);
    expect(action.firstDueKey).toBeNull();

    const firstDated = await mutationResolvers.updateAction(
      null,
      { id: action.id, tbd: "2025-06-01T00:00:00.000Z" },
      ctx
    );
    expect(firstDated.firstDueKey).toBe("2025-06-01");

    const moved = await mutationResolvers.updateAction(
      null,
      { id: action.id, tbd: "2025-06-10T00:00:00.000Z" },
      ctx
    );
    expect(moved.tbd).toEqual(new Date("2025-06-10T00:00:00.000Z"));
    expect(moved.firstDueKey).toBe("2025-06-01"); // frozen — unchanged by the move
  });

  it("freezes firstDueKey to the CURRENT date on the first move of legacy data that predates the column", async () => {
    const user = await createTestUser();
    const ctx = makeCtx(user);
    // Simulate a row dated before this module shipped: tbd set, firstDueKey
    // still null (no backfill, AC-6).
    const legacy = await prisma.action.create({
      data: { title: "Pre-existing", tbd: new Date("2025-05-01T00:00:00.000Z"), userId: user.id },
    });
    expect(legacy.firstDueKey).toBeNull();

    const moved = await mutationResolvers.updateAction(
      null,
      { id: legacy.id, tbd: "2025-05-20T00:00:00.000Z" },
      ctx
    );
    expect(moved.firstDueKey).toBe("2025-05-01"); // frozen to the day it was due BEFORE this move
  });
});

describe("deleteAction", () => {
  it("removes the action", async () => {
    const user = await createTestUser();
    const ctx = makeCtx(user);
    const action = await mutationResolvers.addAction(null, { title: "Temp" }, ctx);
    await mutationResolvers.deleteAction(null, { id: action.id }, ctx);
    const found = await prisma.action.findUnique({ where: { id: action.id } });
    expect(found).toBeNull();
  });
});

describe("reviewSetting on each form's mutation (session rhythm SR3)", () => {
  it("addAction and updateAction save it; omitted keeps it", async () => {
    const user = await createTestUser();
    const ctx = makeCtx(user);
    const plain = await mutationResolvers.addAction(null, { title: "Plain" }, ctx);
    expect(plain.reviewSetting).toBe("ask");
    const known = await mutationResolvers.addAction(null, { title: "Known", reviewSetting: "justToKnow" }, ctx);
    expect(known.reviewSetting).toBe("justToKnow");
    const renamed = await mutationResolvers.updateAction(null, { id: known.id, title: "Renamed" }, ctx);
    expect(renamed.reviewSetting).toBe("justToKnow");
    const changed = await mutationResolvers.updateAction(null, { id: known.id, reviewSetting: "dontAsk" }, ctx);
    expect(changed.reviewSetting).toBe("dontAsk");
  });

  it("an edit that sends done: false leaves done alone (AC-36, D-3)", async () => {
    const user = await createTestUser();
    const ctx = makeCtx(user);
    const action = await prisma.action.create({ data: { title: "Happened", userId: user.id, done: true } });
    const edited = await mutationResolvers.updateAction(null, { id: action.id, title: "Renamed", done: false }, ctx);
    expect(edited.done).toBe(true);
  });

  it("addInterval and updateInterval save it", async () => {
    const user = await createTestUser();
    const ctx = makeCtx(user);
    const interval = await mutationResolvers.addInterval(
      null,
      { title: "Stretch", estimatedTimeMinutes: 10, reviewSetting: "dontAsk" },
      ctx
    );
    expect(interval.reviewSetting).toBe("dontAsk");
    const updated = await mutationResolvers.updateInterval(null, { id: interval.id, reviewSetting: "justToKnow" }, ctx);
    expect(updated.reviewSetting).toBe("justToKnow");
    const untouched = await mutationResolvers.updateInterval(null, { id: interval.id, title: "Stretch 2" }, ctx);
    expect(untouched.reviewSetting).toBe("justToKnow");
  });

  it("addRoutine and updateRoutine save it, for the owner only", async () => {
    const user = await createTestUser();
    const stranger = await createTestUser({ email: "stranger2@example.com" });
    const ctx = makeCtx(user);
    const routine = await mutationResolvers.addRoutine(
      null,
      { title: "Evening", estimatedTimeMinutes: 20, reviewSetting: "justToKnow" },
      ctx
    );
    expect(routine.reviewSetting).toBe("justToKnow");
    const updated = await mutationResolvers.updateRoutine(null, { id: routine.id, reviewSetting: "ask" }, ctx);
    expect(updated.reviewSetting).toBe("ask");
    await expect(
      mutationResolvers.updateRoutine(null, { id: routine.id, reviewSetting: "dontAsk" }, makeCtx(stranger))
    ).rejects.toThrow("Not found");
  });

  it("the SDL exposes reviewSetting on Interval and Routine", async () => {
    const { typeDefs } = await import("../graphql/schema/typeDefs");
    const { print } = await import("graphql");
    const text = print(typeDefs);
    expect(text).toMatch(/type Interval \{[^}]*reviewSetting: ReviewSetting!/);
    expect(text).toMatch(/type Routine \{[^}]*reviewSetting: ReviewSetting!/);
  });
});
