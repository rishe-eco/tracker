import type { PrismaClient, Prisma } from "@prisma/client";
import { withUserLock } from "./userLock";

const REPEAT_UNIT_DAY = "day";
const REPEAT_UNIT_WEEK = "week";
const REPEAT_UNIT_MONTH = "month";
const REPEAT_UNIT_YEAR = "year";

/** Add N days to a dateKey "YYYY-MM-DD", return dateKey. Uses UTC noon to avoid DST. */
function addDaysToDateKey(dateKey: string, days: number): string {
  const d = new Date(dateKey + "T12:00:00.000Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Parse dateKey to Date at UTC midnight for storage (forDate). */
function dateKeyToDate(dateKey: string): Date {
  return new Date(dateKey + "T00:00:00.000Z");
}

/** Get day of week in ISO form (1 = Monday, 7 = Sunday). */
function getISODayOfWeek(d: Date): number {
  const day = d.getUTCDay(); // 0 = Sun, 6 = Sat
  return day === 0 ? 7 : day;
}

/** Date at UTC midnight, dropping the time-of-day. */
function utcMidnight(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

/** Monday (UTC midnight) of the ISO week containing d. */
function startOfISOWeekUTC(d: Date): Date {
  const midnight = utcMidnight(d);
  midnight.setUTCDate(midnight.getUTCDate() - (getISODayOfWeek(d) - 1));
  return midnight;
}

/**
 * Cadence gate for a customRepeatRule occurrence.
 *
 * The rule (daysOfWeek / daysOfMonth / months) has already selected *which*
 * days qualify; this only answers whether `date`'s week/month/year bucket is on
 * the every-N cadence measured from the interval's creation bucket. Crucially it
 * compares whole buckets, NOT the exact anchor day — an "every Tuesday" interval
 * created on a Monday must still fire on Tuesdays. `repeatValue` is the N;
 * `unit` is the rule's unit ("week" | "month" | "year"). Never fires before the
 * creation date.
 */
function matchesRuleCadence(
  createdAt: Date,
  date: Date,
  repeatValue: number,
  unit: string
): boolean {
  const anchorDay = utcMidnight(createdAt);
  const targetDay = utcMidnight(date);
  if (targetDay < anchorDay) return false;

  const n = repeatValue > 0 ? repeatValue : 1;
  switch (unit) {
    case REPEAT_UNIT_WEEK: {
      const weeks = Math.round(
        (startOfISOWeekUTC(date).getTime() - startOfISOWeekUTC(createdAt).getTime()) /
          (7 * 24 * 60 * 60 * 1000)
      );
      return weeks >= 0 && weeks % n === 0;
    }
    case REPEAT_UNIT_MONTH: {
      const months =
        (targetDay.getUTCFullYear() - anchorDay.getUTCFullYear()) * 12 +
        (targetDay.getUTCMonth() - anchorDay.getUTCMonth());
      return months >= 0 && months % n === 0;
    }
    case REPEAT_UNIT_YEAR: {
      const years = targetDay.getUTCFullYear() - anchorDay.getUTCFullYear();
      return years >= 0 && years % n === 0;
    }
    default:
      // Unknown unit: the selected day already matched, so don't over-gate.
      return true;
  }
}

/** Return true if the interval has an occurrence on the given dateKey (YYYY-MM-DD). */
export function intervalOccursOnDate(
  interval: {
    customRepeatDates: string | null;
    customRepeatRule: string | null;
    repeatValue: number;
    repeatUnit: string | null;
    endTime: Date | null;
    createdAt: Date;
  },
  dateKey: string
): boolean {
  const date = new Date(dateKey + "T12:00:00.000Z");
  if (interval.endTime != null && date > interval.endTime) return false;

  // 1) Explicit list of dates
  if (interval.customRepeatDates != null && interval.customRepeatDates !== "") {
    try {
      const arr = JSON.parse(interval.customRepeatDates) as string[];
      if (Array.isArray(arr)) {
        const match = arr.some((s) => String(s).slice(0, 10) === dateKey);
        if (match) return true;
        // If customRepeatDates is set and date not in list, no occurrence (unless repeatUnit also applies - schema says "and/or")
        // We treat customRepeatDates as override: if present and date in list, yes; if present and date not in list, no.
        if (arr.length > 0) return false;
      }
    } catch {
      // fall through
    }
  }

  // 2) customRepeatRule: { unit: "week", daysOfWeek } | { unit: "month", daysOfMonth } | { unit: "year", months, daysOfMonth? }
  if (interval.customRepeatRule != null && interval.customRepeatRule !== "") {
    try {
      const rule = JSON.parse(interval.customRepeatRule) as {
        unit?: string;
        daysOfWeek?: number[];
        daysOfMonth?: number[];
        months?: number[];
        timeOfDayBlocks?: string[];
      };
      // For each unit the rule first selects the qualifying days (daysOfWeek /
      // daysOfMonth / months). The repeatValue cadence is then applied to the
      // week/month/year *bucket* via matchesRuleCadence — NOT to the exact
      // anchor day. Gating on the anchor day (the old dateMatchesRepeatFromAnchor
      // call) forced every occurrence onto the interval's creation weekday /
      // day-of-month, silently dropping the other selected days.
      if (rule.unit === "week" && Array.isArray(rule.daysOfWeek)) {
        const dow = getISODayOfWeek(date);
        if (!rule.daysOfWeek.includes(dow)) return false;
        if (!interval.repeatUnit || interval.repeatValue <= 0) return true;
        return matchesRuleCadence(interval.createdAt, date, interval.repeatValue, REPEAT_UNIT_WEEK);
      }
      if (rule.unit === "month" && Array.isArray(rule.daysOfMonth)) {
        const dom = date.getUTCDate();
        if (!rule.daysOfMonth.includes(dom)) return false;
        if (!interval.repeatUnit || interval.repeatValue <= 0) return true;
        return matchesRuleCadence(interval.createdAt, date, interval.repeatValue, REPEAT_UNIT_MONTH);
      }
      if (rule.unit === "year" && Array.isArray(rule.months)) {
        const month = date.getUTCMonth() + 1; // 1-12
        if (!rule.months.includes(month)) return false;
        if (Array.isArray(rule.daysOfMonth) && rule.daysOfMonth.length > 0) {
          const dom = date.getUTCDate();
          if (!rule.daysOfMonth.includes(dom)) return false;
        }
        if (!interval.repeatUnit || interval.repeatValue <= 0) return true;
        return matchesRuleCadence(interval.createdAt, date, interval.repeatValue, REPEAT_UNIT_YEAR);
      }
    } catch {
      // fall through
    }
  }

  // 3) repeatValue + repeatUnit from anchor (createdAt)
  if (interval.repeatUnit != null && interval.repeatValue > 0) {
    return dateMatchesRepeatFromAnchor(
      interval.createdAt,
      date,
      interval.repeatValue,
      interval.repeatUnit
    );
  }

  // No rule: no occurrence
  return false;
}

/** Parse interval time blocks from customRepeatRule.timeOfDayBlocks; fallback to predictedToDoTime or 09:00. */
export function getIntervalOccurrencesForDate(interval: {
  customRepeatRule: string | null;
  predictedToDoTime: string | null;
}): { startTimeOfDay: string }[] {
  let blocks: string[] = [];
  if (interval.customRepeatRule != null && interval.customRepeatRule !== "") {
    try {
      const rule = JSON.parse(interval.customRepeatRule) as { timeOfDayBlocks?: string[] };
      if (Array.isArray(rule.timeOfDayBlocks)) {
        blocks = rule.timeOfDayBlocks
          .map((s) => String(s).trim().slice(0, 5))
          .filter((s) => /^\d{2}:\d{2}$/.test(s));
      }
    } catch {
      // ignore invalid customRepeatRule
    }
  }
  if (blocks.length === 0) {
    const fallback =
      interval.predictedToDoTime && /^\d{2}:\d{2}$/.test(interval.predictedToDoTime)
        ? interval.predictedToDoTime
        : "09:00";
    blocks = [fallback];
  }
  return blocks.map((startTimeOfDay) => ({ startTimeOfDay }));
}

/** True if date is exactly (anchor + N * repeatValue repeatUnit) for some N >= 0. */
export function dateMatchesRepeatFromAnchor(
  anchor: Date,
  date: Date,
  repeatValue: number,
  repeatUnit: string
): boolean {
  const anchorDay = new Date(Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth(), anchor.getUTCDate()));
  const targetDay = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  if (targetDay < anchorDay) return false;

  const diffMs = targetDay.getTime() - anchorDay.getTime();
  const diffDays = Math.round(diffMs / (24 * 60 * 60 * 1000));

  switch (repeatUnit) {
    case REPEAT_UNIT_DAY:
      return diffDays >= 0 && diffDays % repeatValue === 0;
    case REPEAT_UNIT_WEEK: {
      const diffWeeks = diffDays / 7;
      return diffWeeks >= 0 && Number.isInteger(diffWeeks) && diffWeeks % repeatValue === 0;
    }
    case REPEAT_UNIT_MONTH: {
      const months =
        (targetDay.getUTCFullYear() - anchorDay.getUTCFullYear()) * 12 +
        (targetDay.getUTCMonth() - anchorDay.getUTCMonth());
      return months >= 0 && months % repeatValue === 0 && targetDay.getUTCDate() === anchorDay.getUTCDate();
    }
    default:
      return false;
  }
}

/** Parse routine timeOfDayBlocks JSON; return array of "HH:mm". */
function getRoutineTimeBlocks(timeOfDayBlocks: string | null): string[] {
  if (timeOfDayBlocks == null || timeOfDayBlocks === "") return [];
  try {
    const arr = JSON.parse(timeOfDayBlocks) as string[];
    if (!Array.isArray(arr)) return [];
    return arr
      .map((s) => String(s).trim().slice(0, 5))
      .filter((s) => /^\d{2}:\d{2}$/.test(s));
  } catch {
    return [];
  }
}

/** Return true if routine has at least one occurrence on the given date (e.g. daily). */
function routineOccursOnDate(
  routine: { endTime: Date | null; timeOfDayBlocks: string | null },
  _dateKey: string
): boolean {
  const date = new Date(_dateKey + "T12:00:00.000Z");
  if (routine.endTime != null && date > routine.endTime) return false;
  const blocks = getRoutineTimeBlocks(routine.timeOfDayBlocks);
  return blocks.length > 0;
}

/** Get one occurrence per time block for the routine on the given date. */
function getRoutineOccurrencesForDate(
  routine: { timeOfDayBlocks: string | null; title: string; estimatedTimeMinutes: number | null }
): { startTimeOfDay: string }[] {
  const blocks = getRoutineTimeBlocks(routine.timeOfDayBlocks);
  if (blocks.length === 0) return [{ startTimeOfDay: "09:00" }]; // fallback
  return blocks.map((startTimeOfDay) => ({ startTimeOfDay }));
}

/** The later of two dateKeys (string comparison sorts "YYYY-MM-DD" correctly). */
function laterKey(a: string, b: string): string {
  return a > b ? a : b;
}

/** The earlier of two dateKeys. */
function earlierKey(a: string, b: string): string {
  return a < b ? a : b;
}

/**
 * Gathering's horizon (spec §2.2 #7, build plan AC-48): today through the
 * later of today+2 and the day before the next session's due date
 * (`endDateKey`), capped at today+7. With no due date yet (`endDateKey` null
 * or undefined), the horizon stays today+2 — the original three-day window.
 */
export function getGatheringDateKeys(todayDateKey: string, endDateKey?: string | null): string[] {
  const plusTwo = addDaysToDateKey(todayDateKey, 2);
  const cap = addDaysToDateKey(todayDateKey, 7);
  const lastKey = earlierKey(cap, endDateKey ? laterKey(plusTwo, endDateKey) : plusTwo);

  const keys: string[] = [];
  let key = todayDateKey;
  while (key <= lastKey) {
    keys.push(key);
    key = addDaysToDateKey(key, 1);
  }
  return keys;
}

export type ActionGatheringOptions = {
  /** Current local date "YYYY-MM-DD" (used to compute the gathering horizon). */
  todayDateKey: string;
  /**
   * The day before the next session's due date, if one is known (AC-48). Null
   * or omitted leaves the horizon at today+2.
   */
  endDateKey?: string | null;
  /**
   * If true, skip dates whose gathering already ran — unless an interval or
   * routine has changed since. See the note in `runActionGathering`.
   */
  skipCompletedDates?: boolean;
};

/**
 * Identity of a gathered action: one per source, per date, per time block.
 * Used to dedupe against rows already in the database and against duplicate
 * time blocks within a single run.
 *
 * This is the FALLBACK formula for a row with no stored `gatherKey` (legacy
 * data, AC-6 — no backfill). A row's own `gatherKey` is this same formula
 * frozen at create time, so it still identifies the row after a move or a
 * retime changes `forDate`/`startTimeOfDay` away from it (PD-3, D-2). Dedup
 * always reads `gatherKey ?? gatheredActionKey(row)` — never this function
 * alone — so a moved occurrence is never recreated on its old day and time.
 */
export function gatheredActionKey(action: {
  forDate: Date | null;
  sourceType: string | null;
  sourceId: string | null;
  startTimeOfDay: string | null;
}): string {
  return [
    action.forDate?.getTime() ?? "",
    action.sourceType,
    action.sourceId,
    action.startTimeOfDay,
  ].join("|");
}

/**
 * Per-user serialization for gathering.
 *
 * `runActionGatheringInner` reads the set of already-gathered rows into `seen`,
 * then writes new rows in a per-date transaction — but the read and the write
 * are not atomic. Two overlapping calls for the same user each read "nothing
 * gathered yet" and both insert, producing duplicate gathered actions. It shows
 * up in dev because `TodayPage`'s mount effect double-fires under React
 * StrictMode, but two tabs or a retry race the same way. The dedup is in
 * application code (no DB uniqueness on the gathered-action identity), so the
 * only real defence is to not let two runs for one user overlap.
 *
 * We serialize per user: a call runs only after the prior call for the same user
 * has committed, so its fresh `seen` read sees the prior run's rows and dedupes.
 * Different users never block each other. A single writer is the operative
 * assumption (SQLite is single-writer, so the API is single-process); if this
 * ever runs multi-instance, add a DB-level unique index on
 * (userId, forDate, sourceType, sourceId, startTimeOfDay) as the durable guard —
 * gathered rows are always fully non-null on those columns, and SQLite treats
 * NULLs as distinct, so standalone/project actions are exempt automatically.
 */
export async function runActionGathering(
  prisma: PrismaClient,
  userId: string,
  options: ActionGatheringOptions
): Promise<{ dateKeysProcessed: string[]; actionsCreated: number }> {
  // Serialize per user via the shared in-process lock (see userLock.ts): a call
  // runs only after the prior call for the same user has committed, so its fresh
  // `seen` read sees the prior run's rows and dedupes.
  return withUserLock(`gather:${userId}`, () => runActionGatheringInner(prisma, userId, options));
}

/**
 * Run action gathering for today, today+1, today+2 (or subset).
 * Creates gathered Actions from intervals and routines, and sets actionGatheringCompletedAt on DayState.
 *
 * Query shape matters here — this runs every time Today is opened. Everything
 * the loop needs is read up front (four queries total, regardless of how many
 * intervals or routines exist), and each date's writes commit as one
 * transaction. Doing a findFirst-then-create round trip per action instead cost
 * ~100-400ms per action against SQLite, so a user with 10 intervals across two
 * time blocks waited ~23s.
 *
 * Always call through `runActionGathering`, never directly — it holds the
 * per-user lock that keeps the non-atomic read-then-write from racing itself.
 */
async function runActionGatheringInner(
  prisma: PrismaClient,
  userId: string,
  options: ActionGatheringOptions
): Promise<{ dateKeysProcessed: string[]; actionsCreated: number }> {
  const { todayDateKey, endDateKey = null, skipCompletedDates = true } = options;
  const dateKeys = getGatheringDateKeys(todayDateKey, endDateKey);
  let actionsCreated = 0;
  const dateKeysProcessed: string[] = [];

  const intervals = await prisma.interval.findMany({
    where: { userId, status: "active" },
    include: { steps: { orderBy: { order: "asc" } }, tags: { select: { id: true } } },
  });
  const routines = await prisma.routine.findMany({
    where: { userId, status: "active" },
    include: { steps: { orderBy: { order: "asc" } }, tags: { select: { id: true } } },
  });

  // Marking a date "gathered" must not close it to templates created later.
  // Opening Today gathers all three dates up front, so an interval added
  // afterwards used to be locked out of the whole window and only surfaced
  // once the window rolled past it — two days late. Re-open a date when a
  // template changed after that date was marked. Creation is deduped on
  // (forDate, sourceType, sourceId, startTimeOfDay), so re-running is safe.
  const newestTemplateChange = [...intervals, ...routines].reduce<Date | null>(
    (newest, template) =>
      newest == null || template.updatedAt > newest ? template.updatedAt : newest,
    null
  );

  const dayStates = await prisma.dayState.findMany({
    where: { userId, dateKey: { in: dateKeys } },
    select: { dateKey: true, actionGatheringCompletedAt: true },
  });
  const gatheredAtByDateKey = new Map(
    dayStates.map((d) => [d.dateKey, d.actionGatheringCompletedAt])
  );

  // PD-3 / D-2: a gathered row that has been moved or retimed since it was
  // created no longer sits at the (forDate, startTimeOfDay) it was gathered
  // for, so limiting this read to `forDate: { in: forDates }` would miss it
  // and recreate it on its original day. Its frozen `gatherKey` still dedupes
  // it, so the read is bounded by key instead of by date: every key this run
  // can generate (each date x template x time block, by the formula the
  // create below uses), plus legacy rows with no `gatherKey` (gathered before
  // SR0, a set that no longer grows), which are keyed from their columns. A
  // row whose key this run can't generate can't be a duplicate of anything
  // it creates, so leaving it unread changes no result (SR9 item 4).
  const runKeys: string[] = [];
  for (const dateKey of dateKeys) {
    const forDate = dateKeyToDate(dateKey);
    const keysFor = (
      templateId: string,
      sourceType: "interval" | "routine",
      occurrences: { startTimeOfDay: string }[]
    ) => {
      for (const { startTimeOfDay } of occurrences) {
        runKeys.push(gatheredActionKey({ forDate, sourceType, sourceId: templateId, startTimeOfDay }));
      }
    };
    for (const interval of intervals) {
      if (intervalOccursOnDate(interval, dateKey)) keysFor(interval.id, "interval", getIntervalOccurrencesForDate(interval));
    }
    for (const routine of routines) {
      if (routineOccursOnDate(routine, dateKey)) keysFor(routine.id, "routine", getRoutineOccurrencesForDate(routine));
    }
  }
  const existingActions = await prisma.action.findMany({
    where: {
      userId,
      isGathered: true,
      sourceId: { in: [...intervals.map((i) => i.id), ...routines.map((r) => r.id)] },
      OR: [{ gatherKey: { in: runKeys } }, { gatherKey: null }],
    },
    select: { forDate: true, sourceType: true, sourceId: true, startTimeOfDay: true, gatherKey: true },
  });
  // Grows as we go, so duplicate time blocks within one run dedupe too.
  const seen = new Set(existingActions.map((a) => a.gatherKey ?? gatheredActionKey(a)));

  for (const dateKey of dateKeys) {
    if (skipCompletedDates) {
      const gatheredAt = gatheredAtByDateKey.get(dateKey);
      if (
        gatheredAt != null &&
        (newestTemplateChange == null || gatheredAt >= newestTemplateChange)
      ) {
        continue;
      }
    }

    const forDate = dateKeyToDate(dateKey);
    const toCreate: Prisma.ActionUncheckedCreateInput[] = [];

    const collect = (
      template: {
        id: string;
        title: string;
        estimatedTimeMinutes: number | null;
        tags: { id: string }[];
        reviewSetting: string;
        sortOrder: number | null;
      },
      sourceType: "interval" | "routine",
      occurrences: { startTimeOfDay: string }[]
    ) => {
      for (const { startTimeOfDay } of occurrences) {
        const key = gatheredActionKey({
          forDate,
          sourceType,
          sourceId: template.id,
          startTimeOfDay,
        });
        if (seen.has(key)) continue;
        seen.add(key);

        // Time Themes: snapshot-copy the source's tags at gather time (not a
        // live link — retagging the template only affects future gathers).
        // Tags are deliberately not part of gatheredActionKey's identity, so
        // re-running gathering stays safe/idempotent regardless of tag state.
        // Session rhythm (PD-3): `gatherKey` freezes this row's identity so a
        // later move or retime can't make it look ungathered to a future run
        // (D-2). `reviewSetting`/`sortOrder` copy from the source (§5 SR0's
        // Logic); `firstDueKey` is set now because a gathered row is dated at
        // creation — there is no earlier "undated" state to freeze (PD-7a).
        toCreate.push({
          userId,
          title: template.title,
          estimatedTimeMinutes: template.estimatedTimeMinutes ?? undefined,
          startTimeOfDay,
          forDate,
          sourceType,
          sourceId: template.id,
          isGathered: true,
          priority: "P",
          reviewSetting: template.reviewSetting as Prisma.ActionUncheckedCreateInput["reviewSetting"],
          sortOrder: template.sortOrder,
          firstDueKey: dateKey,
          gatherKey: key,
          tags: { connect: template.tags.map((t) => ({ id: t.id })) },
        });
      }
    };

    // ---- Intervals: one action per interval per date per time block (if occurs)
    for (const interval of intervals) {
      if (!intervalOccursOnDate(interval, dateKey)) continue;
      collect(interval, "interval", getIntervalOccurrencesForDate(interval));
    }

    // ---- Routines: one action per routine per date per time block
    for (const routine of routines) {
      if (!routineOccursOnDate(routine, dateKey)) continue;
      collect(routine, "routine", getRoutineOccurrencesForDate(routine));
    }

    // One transaction per date: the actions and the completion marker land
    // together, so a failure can't leave a date marked gathered but empty.
    const completedAt = new Date();
    await prisma.$transaction([
      ...toCreate.map((data) => prisma.action.create({ data })),
      prisma.dayState.upsert({
        where: { userId_dateKey: { userId, dateKey } },
        create: { userId, dateKey, actionGatheringCompletedAt: completedAt },
        update: { actionGatheringCompletedAt: completedAt },
      }),
    ]);

    actionsCreated += toCreate.length;
    dateKeysProcessed.push(dateKey);
  }

  return { dateKeysProcessed, actionsCreated };
}
