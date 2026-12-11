/**
 * AC-23: the `.test` seed. Its rows, both markers, the allowance, a second run
 * that creates nothing, and the refusals before the database is touched.
 */

import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import bcrypt from "bcrypt";
import { clearDb, prisma } from "../test/helpers";
import {
  MARKER_REFLECT,
  MARKER_SHARED,
  run,
  SEED_EMAIL,
  SEED_PARTNER_EMAIL,
  seedAssistantTest,
} from "../scripts/seedAssistantTest";
import { isTestAccount } from "../services/assistant/fence";
import { toDateKey } from "../services/focusPeriods";
import { addDays } from "../services/rhythm/days";
import { rhythmStatus } from "../services/rhythm/rhythmState";
import { isFrameDone as isLoopFrameDone } from "../services/feelingsNeeds/state";

const NOW = new Date("2031-03-10T09:00:00.000Z");
const PASSWORD = "a-test-only-password";

beforeEach(async () => {
  await clearDb();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});
afterAll(async () => {
  await prisma.$disconnect();
});

const seed = (extra: Partial<Parameters<typeof seedAssistantTest>[1]> = {}) =>
  seedAssistantTest(prisma, { password: PASSWORD, now: NOW, nodeEnv: "development", ...extra });

describe("the seed creates the account and its rows (AC-23)", () => {
  it("one .test user whose password is the one given, hashed", async () => {
    const r = await seed();
    expect(r.created).toBe(true);
    const user = await prisma.user.findUniqueOrThrow({ where: { id: r.userId } });
    expect(user.email).toBe(SEED_EMAIL);
    expect(isTestAccount(user.email)).toBe(true);
    expect(user.password).not.toBe(PASSWORD);
    expect(await bcrypt.compare(PASSWORD, user.password)).toBe(true);
  });

  it("goals, milestones, a project and actions over the coming week", async () => {
    const { userId } = await seed();
    expect(await prisma.goal.count({ where: { userId } })).toBeGreaterThanOrEqual(2);
    const goal = await prisma.goal.findFirstOrThrow({ where: { userId, title: { contains: "stall" } }, include: { milestones: true } });
    expect(goal.milestones.length).toBeGreaterThanOrEqual(2);
    expect(goal.milestones.filter((m) => m.isLast)).toHaveLength(1);
    // AC-23 says projects: one under a milestone and one straight under a goal, both scopes (found at verify AA1).
    const projects = await prisma.project.findMany({ where: { userId } });
    expect(projects.length).toBeGreaterThanOrEqual(2);
    expect(projects.some((p) => p.milestoneId && !p.goalId)).toBe(true);
    expect(projects.some((p) => p.goalId && !p.milestoneId)).toBe(true);

    const actions = await prisma.action.findMany({ where: { userId }, orderBy: { tbd: "asc" } });
    const today = toDateKey(NOW);
    const week = new Set(Array.from({ length: 7 }, (_, i) => addDays(today, i)));
    expect(actions.length).toBeGreaterThanOrEqual(5);
    for (const a of actions) {
      expect(week.has(toDateKey(a.tbd!))).toBe(true);
      expect(a.firstDueKey).toBe(toDateKey(a.tbd!));
      expect(a.estimatedTimeMinutes).toBeGreaterThan(0);
    }
  });

  it("a session record, Reflect, Noticing and loop rows", async () => {
    const { userId } = await seed();
    const session = await prisma.rhythmSession.findFirstOrThrow({ where: { userId } });
    expect(session.completedAt).not.toBeNull();
    expect(session.openForUserId).toBeNull();
    expect(await prisma.reflectEntry.count({ where: { userId } })).toBe(1);
    expect(await prisma.noticingSitting.count({ where: { userId } })).toBe(1);
    expect(await prisma.noticingEntry.count()).toBe(1);
    expect(await prisma.loopSitting.count({ where: { userId } })).toBe(1);
    expect(await prisma.loopEntry.count()).toBe(1);
  });

  it("the session and loop rows read as their services read them (found at verify AA1)", async () => {
    const { userId } = await seed();
    const today = toDateKey(NOW);
    const session = await prisma.rhythmSession.findFirstOrThrow({ where: { userId } });
    // finishSession writes the state's next due date; without it the rhythm reads "first", as if no session ever completed.
    const status = await rhythmStatus(prisma, userId, today);
    expect(status.state).not.toBe("first");
    expect(status.nextDueKey).toBe(session.nextDateKey);
    expect(status.switchDateKey <= session.dateKey).toBe(true);
    // The loop's startSitting refuses before the Day-1 frame, so a completed sitting implies one.
    expect(await isLoopFrameDone(prisma, userId)).toBe(true);
  });

  it("an unshared journal and a shared one, the shared list holding the founder and the partner", async () => {
    await seed();
    const journals = await prisma.journal.findMany({ include: { accessList: true, entries: true } });
    expect(journals).toHaveLength(2);
    const shared = journals.find((j) => j.accessList.length > 1)!;
    const own = journals.find((j) => j.accessList.length === 1)!;
    expect(shared.accessList.map((a) => a.userEmail).sort()).toEqual([SEED_EMAIL, SEED_PARTNER_EMAIL].sort());
    expect(own.accessList.map((a) => a.userEmail)).toEqual([SEED_EMAIL]);
    expect(own.defaultForUserId).not.toBeNull();
    expect(own.entries.length).toBeGreaterThan(0);
    expect(isTestAccount(SEED_PARTNER_EMAIL)).toBe(true);
  });

  it("carries both markers, each only where AC-13 and AC-14 want it", async () => {
    await seed();
    const reflect = await prisma.reflectEntry.findMany();
    expect(JSON.stringify(reflect)).toContain(MARKER_REFLECT);
    expect(JSON.stringify(reflect)).not.toContain(MARKER_SHARED);

    const journals = await prisma.journal.findMany({ include: { accessList: true, entries: true } });
    const shared = journals.find((j) => j.accessList.length > 1)!;
    const own = journals.find((j) => j.accessList.length === 1)!;
    expect(shared.title).toContain(MARKER_SHARED);
    expect(shared.entries.some((e) => e.body.includes(MARKER_SHARED))).toBe(true);
    expect(JSON.stringify(own)).not.toContain("MARKER-");
    expect(JSON.stringify(await prisma.action.findMany())).not.toContain("MARKER-");
  });

  it("allows assistant, with the switch still off", async () => {
    const { userId } = await seed();
    const f = await prisma.userFeature.findUniqueOrThrow({ where: { userId_key: { userId, key: "assistant" } } });
    expect(f.allowedAt).not.toBeNull();
    expect(f.onAt).toBeNull();
  });
});

describe("a second run", () => {
  it("creates nothing, re-allows assistant and says the account exists", async () => {
    const first = await seed();
    const counts = async () => [
      await prisma.user.count(),
      await prisma.goal.count(),
      await prisma.action.count(),
      await prisma.journal.count(),
      await prisma.journalEntry.count(),
      await prisma.reflectEntry.count(),
      await prisma.noticingSitting.count(),
      await prisma.loopSitting.count(),
      await prisma.rhythmSession.count(),
    ];
    const before = await counts();
    await prisma.userFeature.updateMany({ where: { userId: first.userId }, data: { allowedAt: null } });

    const second = await seed();
    expect(second).toEqual({ userId: first.userId, created: false });
    expect(await counts()).toEqual(before);
    const f = await prisma.userFeature.findUniqueOrThrow({ where: { userId_key: { userId: first.userId, key: "assistant" } } });
    expect(f.allowedAt).not.toBeNull();
  });

  it("the script says so, and exits 0 both times", async () => {
    const log = console.log as unknown as ReturnType<typeof vi.fn>;
    vi.stubEnv("NODE_ENV", "development");
    expect(await run(["--password", PASSWORD], prisma, NOW)).toBe(0);
    expect(log.mock.calls.at(-1)![0]).toMatch(/Seeded/);
    expect(await run(["--password", PASSWORD], prisma, NOW)).toBe(0);
    expect(log.mock.calls.at(-1)![0]).toMatch(/exists/);
    expect(log.mock.calls.flat().join(" ")).not.toContain(PASSWORD);
    expect(await prisma.user.count()).toBe(1);
  });
});

describe("the refusals come before the database is touched", () => {
  it("production", async () => {
    await expect(seed({ nodeEnv: "production" })).rejects.toThrow(/production/);
    expect(await prisma.user.count()).toBe(0);
    vi.stubEnv("NODE_ENV", "production");
    expect(await run(["--password", PASSWORD], prisma, NOW)).toBe(1);
    expect(await prisma.user.count()).toBe(0);
  });

  it("no password", async () => {
    await expect(seed({ password: undefined })).rejects.toThrow(/password/);
    await expect(seed({ password: "" })).rejects.toThrow(/password/);
    vi.stubEnv("NODE_ENV", "development");
    expect(await run([], prisma, NOW)).toBe(1);
    expect(await run(["--password"], prisma, NOW)).toBe(1);
    expect(await prisma.user.count()).toBe(0);
  });

  it("neither touches an existing account's allowance", async () => {
    const { userId } = await seed();
    await prisma.userFeature.updateMany({ where: { userId }, data: { allowedAt: null } });
    await expect(seed({ nodeEnv: "production" })).rejects.toThrow();
    const f = await prisma.userFeature.findUniqueOrThrow({ where: { userId_key: { userId, key: "assistant" } } });
    expect(f.allowedAt).toBeNull();
  });
});
