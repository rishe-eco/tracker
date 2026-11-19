import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { prisma, clearDb, createTestUser } from "../test/helpers";
import { formatGateReport, gateReport, loadGateData } from "../services/rhythm/gateReport";

// T0 = 2026-12-01: every key below is T0 plus an offset, never today's date.
const T0 = "2026-12-01";
const d = (n: number) => {
  const x = new Date(T0 + "T12:00:00.000Z");
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
};
const at = (key: string, hhmmss = "00:00:00") => new Date(`${key}T${hhmmss}.000Z`);

beforeEach(async () => {
  await clearDb();
});
afterAll(async () => {
  await prisma.$disconnect();
});

async function session(
  userId: string,
  dateKey: string,
  range: [number, number],
  opts: {
    start?: [number, string];
    finish?: [number, string];
    completed?: boolean;
    next?: number;
    gapChoice?: "fillIn" | "notTracked";
  } = {}
) {
  return prisma.rhythmSession.create({
    data: {
      userId,
      dateKey,
      startedAt: at(dateKey),
      lookBackFromKey: d(range[0]),
      lookBackToKey: d(range[1]),
      gapChoice: opts.gapChoice,
      lookBackStartedAt: opts.start ? at(d(opts.start[0]), opts.start[1]) : null,
      lookBackFinishedAt: opts.finish ? at(d(opts.finish[0]), opts.finish[1]) : null,
      nextDateKey: opts.next != null ? d(opts.next) : null,
      completedAt: opts.completed === false ? null : at(dateKey, "12:00:00"),
    },
  });
}

function action(userId: string, title: string, planned: number, extra: Record<string, unknown> = {}) {
  return prisma.action.create({ data: { title, userId, tbd: at(d(planned)), ...extra } });
}

function record(userId: string, actionId: string, day: number, extra: Record<string, unknown> = {}) {
  return prisma.dayRecord.create({ data: { userId, actionId, dateKey: d(day), ...extra } });
}

/** The same shapes for a second user, which must change nothing. */
async function otherUsersRows() {
  const other = await createTestUser({ email: "other@example.com" });
  await prisma.rhythmState.create({ data: { userId: other.id, switchDateKey: d(0) } });
  const s = await session(other.id, d(3), [0, 3], { start: [3, "10:00:00"], finish: [3, "10:01:00"], next: 6 });
  const a = await action(other.id, "Other's item", 1);
  await record(other.id, a.id, 1, { crossedAt: at(d(1), "08:00:00"), answer: "happened", answerSessionId: s.id });
  await action(other.id, "Other's left item", 2);
  await record(other.id, a.id, 10, { crossedAt: at(d(10), "08:00:00") });
}

async function buildFixture() {
  const user = await createTestUser();
  await prisma.rhythmState.create({ data: { userId: user.id, switchDateKey: d(0), nextDueKey: d(30) } });

  const s1 = await session(user.id, d(2), [0, 2], { start: [2, "10:00:00"], finish: [2, "10:04:31"], next: 5 });
  await session(user.id, d(5), [3, 5], { start: [5, "10:00:00"], finish: [5, "10:06:00"], next: 8 });
  // Paused: finished on a later date. Its gap is stored, six days long.
  const s3 = await session(user.id, d(14), [6, 14], { start: [14, "23:50:00"], finish: [15, "00:05:00"], next: 17 });
  await prisma.rhythmGap.create({
    data: { sessionId: s3.id, userId: user.id, fromKey: d(6), toKey: d(11), plannedItems: "[]" },
  });
  // Started and never completed.
  await session(user.id, d(20), [15, 20], { completed: false });
  // Filled-in return, completed with no look-back times.
  await session(user.id, d(22), [15, 22], { gapChoice: "fillIn", next: 25 });
  await session(user.id, d(26), [23, 26], { start: [26, "09:00:00"], finish: [26, "09:12:00"], next: 30 });
  await session(user.id, d(27), [27, 27], { start: [27, "10:00:00"], finish: [27, "10:01:01"] });

  // W1 items: no record, no answer after Skip the rest, didn't happen with no follow-up, a gathered one.
  await action(user.id, "W1 no record", 1);
  const skipped = await action(user.id, "W1 skipped rest", 4);
  await record(user.id, skipped.id, 4);
  const didnt = await action(user.id, "W1 didnt happen", 13);
  await record(user.id, didnt.id, 13, { answer: "didntHappen", answeredAt: at(d(14), "10:01:00"), answerSessionId: s3.id });
  await prisma.action.create({
    data: { title: "W1 gathered", userId: user.id, isGathered: true, forDate: at(d(25)) },
  });
  // Not W1.
  const crossed = await action(user.id, "Crossed, unanswered", 3);
  await record(user.id, crossed.id, 3, { crossedAt: at(d(3), "08:00:00") });
  const moved = await action(user.id, "Didnt, moved", 13);
  await record(user.id, moved.id, 13, {
    answer: "didntHappen",
    followUp: "moved",
    answeredAt: at(d(14), "10:02:00"),
    answerSessionId: s3.id,
  });
  const inGap = await action(user.id, "Inside the stored gap", 8);
  await record(user.id, inGap.id, 8, { crossedAt: at(d(8), "08:00:00") });
  await action(user.id, "Inside the gap, no record", 9);
  await action(user.id, "Covered by no finished look-back", 18);
  await action(user.id, "Dont ask", 2, { reviewSetting: "dontAsk" });
  await action(user.id, "Fated", 1, { actionFate: "Backlog" });
  const happened = await action(user.id, "Answered happened", 0, { done: true });
  await record(user.id, happened.id, 0, { answer: "happened", answeredAt: at(d(2), "10:03:00"), answerSessionId: s1.id });

  await otherUsersRows();
  return user;
}

describe("rhythmGate report", () => {
  it("computes every measure over the fixture and ignores another user's rows", async () => {
    const user = await buildFixture();
    const data = await loadGateData(prisma, user.id, d(0));
    const r = gateReport(data, d(0));
    if (r.noState) throw new Error("expected a state");

    expect(r.fromKey).toBe(d(0));
    expect(r.toKey).toBe(d(27));

    // M1
    expect(r.m1.held).toEqual([d(2), d(5), d(14), d(22), d(26), d(27)]);
    expect(r.m1.notCompleted).toEqual([d(20)]);

    // M2: the filled-in return, the stored gap, and the trailing stretch
    expect(r.m2.stretches.map((s) => [s.fromKey, s.toKey, s.days, s.gap, s.trailing])).toEqual([
      [d(0), d(2), 2, null, false],
      [d(2), d(5), 3, null, false],
      [d(5), d(14), 9, "gap stored", false],
      [d(14), d(22), 8, "filled in", false],
      [d(22), d(26), 4, null, false],
      [d(26), d(27), 1, null, false],
      [d(27), d(27), 0, null, true],
    ]);
    expect(r.m2.longestDays).toBe(9);

    // M3: 61, 271, 360, 720 unpaused: the even-count median rounds down (631 / 2)
    expect(r.m3.medianSeconds).toBe(315);
    expect(r.m3.noTimes).toEqual([d(22)]);
    expect(r.m3.lookBacks.filter((l) => l.paused).map((l) => [l.dateKey, l.seconds])).toEqual([[d(14), 900]]);
    // items per look-back: days less the stored gap, and the answered records
    expect(r.m3.lookBacks.map((l) => [l.dateKey, l.days, l.answered])).toEqual([
      [d(2), 3, 1],
      [d(5), 3, 0],
      [d(14), 3, 2],
      [d(22), 8, 0],
      [d(26), 4, 0],
      [d(27), 1, 0],
    ]);

    // begun after its due date
    expect(r.afterDue).toEqual([d(14), d(20), d(22), d(26)]);

    // M6: the crossed record on d3 and on d8; the other user's d10 is not here
    expect(r.m6.daysCrossed).toBe(2);

    // W1
    expect(r.w1.items).toEqual([
      { title: "W1 no record", dayKey: d(1), sessionDateKey: d(2) },
      { title: "W1 skipped rest", dayKey: d(4), sessionDateKey: d(5) },
      { title: "W1 didnt happen", dayKey: d(13), sessionDateKey: d(14) },
      { title: "W1 gathered", dayKey: d(25), sessionDateKey: d(26) },
    ]);

    const text = formatGateReport(r);
    expect(text).toContain("M1 sessions held: 6");
    expect(text).toContain(`  ${d(14)}: 15:00, 3 days, 2 answered`);
    expect(text).toContain("M3 look-back time, median of unpaused: 5:15");
    expect(text).toContain(`  ${d(5)} to ${d(14)}: 9 days, gap stored`);
    expect(text).toContain(`  ${d(27)} to ${d(27)}: 0 days, no session after it`);
    expect(text).toContain("M6 days with a crossing: 2 of 28");
    expect(text).toContain(`  W1 no record, planned ${d(1)}, session ${d(2)}`);
    expect(text).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-/); // no session ids
  });

  it("reads a look-back over 30 minutes as paused", async () => {
    const user = await buildFixture();
    const data = await loadGateData(prisma, user.id, d(0));
    const s2 = data.sessions.find((s) => s.dateKey === d(5))!;
    s2.lookBackFinishedAt = at(d(5), "10:30:01");
    const r = gateReport(data, d(0));
    if (r.noState) throw new Error("expected a state");
    expect(r.m3.lookBacks.find((l) => l.dateKey === d(5))).toMatchObject({ seconds: 1801, paused: true });
    expect(r.m3.medianSeconds).toBe(271); // 61, 271, 720
  });

  it("counts the answers of a no-times session whose range starts before the window", async () => {
    const user = await createTestUser();
    await prisma.rhythmState.create({ data: { userId: user.id, switchDateKey: d(-10) } });
    // Completed with no look-back times, its range opening six days before --from.
    const s = await session(user.id, d(1), [-6, 0]);
    const a = await action(user.id, "Answered before the window", -5, { done: true });
    await record(user.id, a.id, -5, { answer: "happened", answeredAt: at(d(1), "10:00:00"), answerSessionId: s.id });
    const r = gateReport(await loadGateData(prisma, user.id, d(0)), d(0));
    if (r.noState) throw new Error("expected a state");
    expect(r.m3.noTimes).toEqual([d(1)]);
    expect(r.m3.lookBacks).toEqual([{ dateKey: d(1), seconds: null, paused: false, days: 7, answered: 1 }]);
  });

  it("prints no rhythm state and stops when the user has none", async () => {
    const user = await createTestUser();
    const r = gateReport(await loadGateData(prisma, user.id, d(0)), d(0));
    expect(r.noState).toBe(true);
    expect(formatGateReport(r)).toContain("no rhythm state");
  });
});

describe("rhythmGate writes nothing (fence)", () => {
  const WRITE = /\.(create|createMany|update|updateMany|upsert|delete|deleteMany|executeRaw)\w*\(|\$executeRaw/;
  const read = (p: string) => readFileSync(join(__dirname, p), "utf8");

  it("matches a planted write", () => {
    expect(WRITE.test("await prisma.action.update({ where })")).toBe(true);
    expect(WRITE.test("prisma.$executeRaw`x`")).toBe(true);
  });

  it("matches nothing in the report or the script", () => {
    expect(WRITE.test(read("../services/rhythm/gateReport.ts"))).toBe(false);
    expect(WRITE.test(read("../scripts/rhythmGate.ts"))).toBe(false);
  });
});
