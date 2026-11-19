/**
 * The record query behind `rhythmGate` (session-rhythm build plan §5 SR8,
 * eval plan §3.A): the gate's measures, read from one user's rhythm tables.
 *
 * Read-only. `loadGateData` only reads; `gateReport` is pure (rows in, a typed
 * report out); `formatGateReport` makes the plain text the founder pastes.
 * Nothing here writes, and nothing exposes it to the app.
 */
import type { PrismaClient } from "@prisma/client";
import { dateKeyToDate, toDateKey } from "../focusPeriods";
import { addDays, plannedDayKey } from "./days";

export const WINDOW_DAYS = 28;
/** A stretch longer than this is asked about (M2). */
const LONG_STRETCH_DAYS = 7;
/** A look-back over this long counts as paused (M3, F8). */
const PAUSED_SECONDS = 30 * 60;

// ── data ──────────────────────────────────────────────────────────────────

export type GateSession = {
  id: string;
  dateKey: string;
  startedAt: Date;
  lookBackFromKey: string;
  lookBackToKey: string;
  gapChoice: string | null;
  lookBackStartedAt: Date | null;
  lookBackFinishedAt: Date | null;
  nextDateKey: string | null;
  completedAt: Date | null;
};
export type GateGap = { sessionId: string; fromKey: string; toKey: string };
export type GateRecord = {
  actionId: string;
  dateKey: string;
  crossedAt: Date | null;
  answer: string | null;
  followUp: string | null;
  answerSessionId: string | null;
};
export type GateAction = {
  id: string;
  title: string;
  isGathered: boolean;
  tbd: Date | null;
  forDate: Date | null;
};
export type GateData = {
  state: { switchDateKey: string } | null;
  sessions: GateSession[];
  gaps: GateGap[];
  records: GateRecord[];
  actions: GateAction[];
};

/** Every query is filtered by `userId`; nothing is written. */
export async function loadGateData(prisma: PrismaClient, userId: string, fromKey: string): Promise<GateData> {
  const toKey = addDays(fromKey, WINDOW_DAYS - 1);
  const [state, sessions, gaps] = await Promise.all([
    prisma.rhythmState.findUnique({ where: { userId }, select: { switchDateKey: true } }),
    prisma.rhythmSession.findMany({ where: { userId, dateKey: { lte: toKey } }, orderBy: { dateKey: "asc" } }),
    prisma.rhythmGap.findMany({ where: { userId }, select: { sessionId: true, fromKey: true, toKey: true } }),
  ]);
  // Every window session's look-back range, wherever it lies: W1 reads the days
  // the finished ones covered, and items per look-back counts the records any
  // completed one answered, with or without look-back times.
  const windowSessions = sessions.filter((s) => s.dateKey >= fromKey);
  const lo = windowSessions.reduce((m, s) => (s.lookBackFromKey < m ? s.lookBackFromKey : m), fromKey);
  const hi = windowSessions.reduce((m, s) => (s.lookBackToKey > m ? s.lookBackToKey : m), toKey);
  const [records, actions] = await Promise.all([
    prisma.dayRecord.findMany({
      where: { userId, dateKey: { gte: lo, lte: hi } },
      select: { actionId: true, dateKey: true, crossedAt: true, answer: true, followUp: true, answerSessionId: true },
    }),
    prisma.action.findMany({
      where: {
        userId,
        reviewSetting: "ask",
        actionFate: null,
        done: false,
        OR: [
          { isGathered: false, tbd: { gte: dateKeyToDate(lo), lt: dateKeyToDate(addDays(hi, 1)) } },
          { isGathered: true, forDate: { gte: dateKeyToDate(lo), lt: dateKeyToDate(addDays(hi, 1)) } },
        ],
      },
      select: { id: true, title: true, isGathered: true, tbd: true, forDate: true },
    }),
  ]);
  return { state, sessions, gaps, records, actions };
}

// ── report ────────────────────────────────────────────────────────────────

export type GateStretch = {
  fromKey: string;
  toKey: string;
  days: number;
  /** Only for a stretch over 7 days; null otherwise. */
  gap: "gap stored" | "filled in" | "neither" | null;
  /** The trailing stretch, from the last session to the window's last day. */
  trailing: boolean;
};
export type GateLookBack = {
  dateKey: string;
  seconds: number | null;
  paused: boolean;
  days: number;
  answered: number;
};
export type GateLeftBehind = { title: string; dayKey: string; sessionDateKey: string };

export type GateReport =
  | { noState: true; fromKey: string; toKey: string }
  | {
      noState: false;
      fromKey: string;
      toKey: string;
      m1: { held: string[]; notCompleted: string[] };
      m2: { stretches: GateStretch[]; longestDays: number };
      m3: { lookBacks: GateLookBack[]; noTimes: string[]; medianSeconds: number | null };
      afterDue: string[];
      m6: { daysCrossed: number };
      w1: { items: GateLeftBehind[] };
    };

export function daysBetween(a: string, b: string): number {
  return Math.round((dateKeyToDate(b).getTime() - dateKeyToDate(a).getTime()) / 86_400_000);
}

function keysBetween(from: string, to: string): string[] {
  const keys: string[] = [];
  for (let k = from; k <= to; k = addDays(k, 1)) keys.push(k);
  return keys;
}

function order(a: GateSession, b: GateSession): number {
  if (a.dateKey !== b.dateKey) return a.dateKey < b.dateKey ? -1 : 1;
  return a.startedAt.getTime() - b.startedAt.getTime();
}

export function medianSeconds(values: number[]): number | null {
  if (values.length === 0) return null;
  const v = [...values].sort((a, b) => a - b);
  const mid = v.length >> 1;
  return v.length % 2 === 1 ? v[mid] : Math.floor((v[mid - 1] + v[mid]) / 2);
}

export function gateReport(data: GateData, fromKey: string): GateReport {
  const toKey = addDays(fromKey, WINDOW_DAYS - 1);
  if (!data.state) return { noState: true, fromKey, toKey };

  const inWindow = (k: string) => k >= fromKey && k <= toKey;
  const gapOf = new Map(data.gaps.map((g) => [g.sessionId, g]));
  const sessions = [...data.sessions].sort(order);
  const completed = sessions.filter((s) => s.completedAt != null);
  const windowSessions = sessions.filter((s) => inWindow(s.dateKey));
  const windowCompleted = windowSessions.filter((s) => s.completedAt != null);

  // The days a session's look-back covered: its range, less its stored gap.
  const coveredDays = (s: GateSession): string[] => {
    const gap = gapOf.get(s.id);
    return keysBetween(s.lookBackFromKey, s.lookBackToKey).filter((k) => !gap || k < gap.fromKey || k > gap.toKey);
  };

  // M1
  const m1 = {
    held: windowCompleted.map((s) => s.dateKey),
    notCompleted: windowSessions.filter((s) => s.completedAt == null).map((s) => s.dateKey),
  };

  // M2
  const stretches: GateStretch[] = [];
  for (const s of windowCompleted) {
    const prior = [...completed].reverse().find((c) => c.id !== s.id && order(c, s) < 0);
    const start = prior ? prior.dateKey : data.state.switchDateKey;
    const days = daysBetween(start, s.dateKey);
    stretches.push({
      fromKey: start,
      toKey: s.dateKey,
      days,
      gap: days > LONG_STRETCH_DAYS ? (gapOf.has(s.id) ? "gap stored" : s.gapChoice === "fillIn" ? "filled in" : "neither") : null,
      trailing: false,
    });
  }
  const lastSession = [...completed].reverse().find((c) => c.dateKey <= toKey);
  const trailStart = lastSession ? lastSession.dateKey : data.state.switchDateKey;
  stretches.push({ fromKey: trailStart, toKey, days: daysBetween(trailStart, toKey), gap: null, trailing: true });
  const longestDays = stretches.reduce((m, s) => Math.max(m, s.days), 0);

  // M3 and items per look-back
  const answeredBySession = new Map<string, number>();
  for (const r of data.records) {
    if (r.answer != null && r.answerSessionId) answeredBySession.set(r.answerSessionId, (answeredBySession.get(r.answerSessionId) ?? 0) + 1);
  }
  const lookBacks: GateLookBack[] = [];
  const noTimes: string[] = [];
  for (const s of windowCompleted) {
    const days = coveredDays(s).length;
    const answered = answeredBySession.get(s.id) ?? 0;
    if (!s.lookBackStartedAt || !s.lookBackFinishedAt) {
      noTimes.push(s.dateKey);
      lookBacks.push({ dateKey: s.dateKey, seconds: null, paused: false, days, answered });
      continue;
    }
    const seconds = Math.floor((s.lookBackFinishedAt.getTime() - s.lookBackStartedAt.getTime()) / 1000);
    const paused =
      toDateKey(s.lookBackFinishedAt) > toDateKey(s.lookBackStartedAt) || seconds > PAUSED_SECONDS;
    lookBacks.push({ dateKey: s.dateKey, seconds, paused, days, answered });
  }
  const unpaused = lookBacks.filter((l) => l.seconds != null && !l.paused).map((l) => l.seconds as number);

  // Begun after the due date the previous completed session set
  const afterDue: string[] = [];
  for (const s of windowSessions) {
    const prev = [...completed].reverse().find((c) => c.id !== s.id && order(c, s) < 0);
    if (prev && prev.nextDateKey && s.dateKey > prev.nextDateKey) afterDue.push(s.dateKey);
  }

  // M6
  const m6 = new Set(data.records.filter((r) => inWindow(r.dateKey) && r.crossedAt != null).map((r) => r.dateKey));

  // W1
  const dayOwner = new Map<string, string>(); // day key -> the session date that covered it
  for (const s of windowSessions) {
    if (!s.lookBackFinishedAt) continue;
    for (const k of coveredDays(s)) if (!dayOwner.has(k)) dayOwner.set(k, s.dateKey);
  }
  const recordFor = new Map(data.records.map((r) => [`${r.actionId}|${r.dateKey}`, r]));
  const items: GateLeftBehind[] = [];
  for (const a of data.actions) {
    const key = plannedDayKey(a);
    const owner = key ? dayOwner.get(key) : undefined;
    if (!key || !owner) continue;
    const r = recordFor.get(`${a.id}|${key}`);
    const left = !r || (r.answer == null && r.crossedAt == null) || (r.answer === "didntHappen" && r.followUp == null);
    if (left) items.push({ title: a.title, dayKey: key, sessionDateKey: owner });
  }
  items.sort((x, y) => (x.dayKey === y.dayKey ? x.title.localeCompare(y.title) : x.dayKey < y.dayKey ? -1 : 1));

  return {
    noState: false,
    fromKey,
    toKey,
    m1,
    m2: { stretches, longestDays },
    m3: { lookBacks, noTimes, medianSeconds: medianSeconds(unpaused) },
    afterDue,
    m6: { daysCrossed: m6.size },
    w1: { items },
  };
}

// ── text ──────────────────────────────────────────────────────────────────

export function mss(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

export function formatGateReport(report: GateReport): string {
  const out: string[] = [`Window: ${report.fromKey} to ${report.toKey} (${WINDOW_DAYS} days)`];
  if (report.noState) {
    out.push("no rhythm state");
    return out.join("\n");
  }
  const list = (lines: string[]) => lines.forEach((l) => out.push(`  ${l}`));

  out.push(`M1 sessions held: ${report.m1.held.length}`);
  list(report.m1.held);
  out.push(`Started and not completed: ${report.m1.notCompleted.length}`);
  list(report.m1.notCompleted);

  out.push(`M2 longest stretch: ${report.m2.longestDays} days`);
  list(
    report.m2.stretches.map(
      (s) =>
        `${s.fromKey} to ${s.toKey}: ${s.days} days` +
        (s.trailing ? ", no session after it" : "") +
        (s.gap ? `, ${s.gap}` : "")
    )
  );

  const typical = report.m3.medianSeconds;
  out.push(`M3 look-back time, median of unpaused: ${typical == null ? "none" : mss(typical)}`);
  list(
    report.m3.lookBacks
      .filter((l) => l.seconds != null && !l.paused)
      .map((l) => `${l.dateKey}: ${mss(l.seconds as number)}, ${l.days} days, ${l.answered} answered`)
  );
  const paused = report.m3.lookBacks.filter((l) => l.paused);
  out.push(`Paused look-backs: ${paused.length}`);
  list(paused.map((l) => `${l.dateKey}: ${mss(l.seconds as number)}, ${l.days} days, ${l.answered} answered`));
  out.push(`No look-back times: ${report.m3.noTimes.length}`);
  list(report.m3.noTimes.map((k) => {
    const l = report.m3.lookBacks.find((x) => x.dateKey === k)!;
    return `${k}: no look-back times, ${l.days} days, ${l.answered} answered`;
  }));

  out.push(`Begun after its due date: ${report.afterDue.length}`);
  list(report.afterDue);
  out.push(`M6 days with a crossing: ${report.m6.daysCrossed} of ${WINDOW_DAYS}`);
  out.push(`W1 left behind: ${report.w1.items.length}`);
  list(report.w1.items.map((i) => `${i.title}, planned ${i.dayKey}, session ${i.sessionDateKey}`));
  return out.join("\n");
}
