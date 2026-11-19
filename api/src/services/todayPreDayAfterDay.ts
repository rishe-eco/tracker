import type { PrismaClient } from "@prisma/client";

const DATE_KEY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function addDays(dateKey: string, n: number): string {
  const d = new Date(dateKey + "T12:00:00.000Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function dateKeyToDate(dateKey: string): Date {
  return new Date(dateKey + "T00:00:00.000Z");
}

function toDateKey(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** Minutes from midnight for "HH:mm". */
export function timeToMinutes(s: string): number {
  const [h, m] = s.split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

/** Overlap: [startA, startA+estA) vs [startB, startB+estB). */
export function overlaps(
  startMinA: number,
  estMinA: number,
  startMinB: number,
  estMinB: number
): boolean {
  const endA = startMinA + (estMinA ?? 0);
  const endB = startMinB + (estMinB ?? 0);
  return startMinA < endB && startMinB < endA;
}

/** All actions for a single day: linked (tbd=date), standalone (tbd=date, no project), gathered (forDate=date). */
export async function getTodayActions(prisma: PrismaClient, userId: string, dateKey: string) {
  if (!DATE_KEY_REGEX.test(dateKey)) return [];
  const date = dateKeyToDate(dateKey);
  const nextDay = dateKeyToDate(addDays(dateKey, 1));

  const [byTbd, byForDate] = await Promise.all([
    prisma.action.findMany({
      where: {
        userId,
        tbd: { gte: date, lt: nextDay },
        actionFate: null,
      },
      // Time Themes: tags are fetched here (not lazy-loaded per action) so the
      // Pre-day picker and Today page can rank/mark matches without N+1 queries.
      include: { project: true, tags: true },
    }),
    prisma.action.findMany({
      where: {
        userId,
        isGathered: true,
        forDate: { gte: date, lt: nextDay },
        actionFate: null,
      },
      include: { tags: true },
    }),
  ]);

  return [...byTbd, ...byForDate];
}

/** Not-done actions for date, grouped for After-day wizard. */
export async function getNotDoneActionsForDate(
  prisma: PrismaClient,
  userId: string,
  dateKey: string
): Promise<{
  nonLinkedGathered: any[];
  linkedGathered: any[];
  linkedManual: any[];
  standalone: any[];
}> {
  if (!DATE_KEY_REGEX.test(dateKey)) {
    return { nonLinkedGathered: [], linkedGathered: [], linkedManual: [], standalone: [] };
  }

  const date = dateKeyToDate(dateKey);
  const nextDay = dateKeyToDate(addDays(dateKey, 1));

  const notDoneGathered = await prisma.action.findMany({
    where: {
      userId,
      isGathered: true,
      forDate: { gte: date, lt: nextDay },
      done: false,
      actionFate: null,
    },
  });

  const notDoneStandalone = await prisma.action.findMany({
    where: {
      userId,
      tbd: { gte: date, lt: nextDay },
      done: false,
      actionFate: null,
      projectId: null,
      isGathered: false,
    },
  });

  // Actions the user attached to a project. These used to fall out of After-day
  // entirely — Today showed them, then they vanished without a disposition.
  // `isGathered: false` is what keeps interval- and routine-sourced work out of
  // this group; those are handled by the two gathered groups below.
  const notDoneLinkedManual = await prisma.action.findMany({
    where: {
      userId,
      tbd: { gte: date, lt: nextDay },
      done: false,
      actionFate: null,
      projectId: { not: null },
      isGathered: false,
    },
    include: { project: true },
  });

  const intervalIds = notDoneGathered
    .filter((a) => a.sourceType === "interval" && a.sourceId)
    .map((a) => a.sourceId!);
  const linkedIntervalIds = new Set<string>();
  if (intervalIds.length > 0) {
    const intervals = await prisma.interval.findMany({
      where: { id: { in: intervalIds }, userId },
      select: { id: true, goalId: true, milestoneId: true, projectId: true },
    });
    for (const i of intervals) {
      if (i.goalId ?? i.milestoneId ?? i.projectId) linkedIntervalIds.add(i.id);
    }
  }

  const nonLinkedGathered: any[] = [];
  const linkedGathered: any[] = [];
  for (const a of notDoneGathered) {
    if (a.sourceType === "routine") {
      nonLinkedGathered.push(a);
    } else if (a.sourceType === "interval" && a.sourceId && linkedIntervalIds.has(a.sourceId)) {
      linkedGathered.push(a);
    } else {
      nonLinkedGathered.push(a);
    }
  }

  return {
    nonLinkedGathered,
    linkedGathered,
    linkedManual: notDoneLinkedManual,
    standalone: notDoneStandalone,
  };
}
