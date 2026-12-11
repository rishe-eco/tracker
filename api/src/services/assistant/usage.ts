/**
 * The usage record (PD-23, D-23): one `AssistantUsageDay` row per account and
 * server day. The counts are an upsert with `increment`, never read-then-write
 * (the `@@unique([userId, dayKey])` constraint), so two turns can't lose a count.
 */
import type { Prisma, PrismaClient } from "@prisma/client";
import { addDays, isValidDateKey } from "../rhythm/days";
import { dateKeyToDate } from "../focusPeriods";

type Db = PrismaClient | Prisma.TransactionClient;

export const DEFAULT_DAILY_TURN_LIMIT = 100;

const pad = (n: number) => String(n).padStart(2, "0");

/**
 * The server's calendar day, "YYYY-MM-DD": the process's own local day, not
 * `toDateKey`'s UTC day, because PD-23 names the server's day and the container's
 * zone fixes it (P0-7). Every usage row, the cap and its `liftsOn` read it here.
 */
export function serverDayKey(now: Date = new Date()): string {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** The day after the server's: when a capped person can send again. */
export function liftsOn(now: Date = new Date()): string {
  return addDays(serverDayKey(now), 1);
}

/** `ASSISTANT_DAILY_TURN_LIMIT`, read on every call so a test can set it; anything but a positive whole number is the default. */
export function dailyTurnLimit(): number {
  const raw = process.env.ASSISTANT_DAILY_TURN_LIMIT?.trim();
  const n = raw ? Number(raw) : NaN;
  return Number.isInteger(n) && n > 0 ? n : DEFAULT_DAILY_TURN_LIMIT;
}

/**
 * A client's `todayKey` is Gregorian when it is a real date and within two days
 * of the server's: a Jalali key (`1405-09-20`) has the format, and time zones
 * never put a person more than two days from the server.
 */
export function isGregorianTodayKey(key: unknown, now: Date = new Date()): key is string {
  if (!isValidDateKey(key)) return false;
  const days = Math.abs(dateKeyToDate(key).getTime() - dateKeyToDate(serverDayKey(now)).getTime()) / 86_400_000;
  return days <= 2;
}

/** The turns counted for the cap today. A read for the check; nothing is stored. */
export async function turnsStartedOn(db: Db, userId: string, dayKey: string): Promise<number> {
  const row = await db.assistantUsageDay.findUnique({ where: { userId_dayKey: { userId, dayKey } }, select: { turnsStarted: true } });
  return row?.turnsStarted ?? 0;
}

/** A message counts once (`messagesSent`) and a turn each time it starts (`turnsStarted`); a Retry is a turn and not a message. */
export function countTurnStarted(db: Db, userId: string, dayKey: string, isMessage: boolean) {
  const messages = isMessage ? 1 : 0;
  return db.assistantUsageDay.upsert({
    where: { userId_dayKey: { userId, dayKey } },
    create: { userId, dayKey, turnsStarted: 1, messagesSent: messages },
    update: { turnsStarted: { increment: 1 }, messagesSent: { increment: messages } },
  });
}

/** A failed turn goes on the day its turn was counted in (decision 5). */
export function countFailedTurn(db: Db, userId: string, dayKey: string) {
  return db.assistantUsageDay.upsert({
    where: { userId_dayKey: { userId, dayKey } },
    create: { userId, dayKey, failedTurns: 1 },
    update: { failedTurns: { increment: 1 } },
  });
}
