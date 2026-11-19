/**
 * Quick capture (session-rhythm build plan §5 SR3's Logic): the one-field
 * "add an action" the top bar's Add control and `N` open. The action is
 * standalone (no project), "ask me", and dated on the day the person chose —
 * today when they chose none — or on no day at all.
 */
import type { Action, PrismaClient } from "@prisma/client";
import { assertDateKey, plannedDayData } from "./days";

export const CAPTURE_TITLE_MAX = 200;

const TIME_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

export type CaptureInput = {
  title: string;
  /** The client's own local "today" at save (not at open), so a sheet left open past midnight dates correctly. */
  todayKey: string;
  /** The day to put it on, today or later. Omitted means today. Refused together with `noDate`. */
  dateKey?: string | null;
  /** "No date yet": the action is saved with no planned day. */
  noDate?: boolean | null;
  /** HH:mm, only kept for a dated action. */
  startTimeOfDay?: string | null;
};

export async function captureAction(
  prisma: PrismaClient,
  ctx: { user: { id: string } },
  input: CaptureInput
): Promise<Action> {
  const title = String(input.title ?? "").trim();
  if (title.length < 1) throw new Error("A title needs at least one character.");
  if (title.length > CAPTURE_TITLE_MAX) throw new Error("A title can be at most 200 characters.");

  assertDateKey(input.todayKey);
  const noDate = input.noDate === true;
  if (noDate && input.dateKey != null) throw new Error("Choose a day or no date, not both.");
  if (input.dateKey != null) {
    assertDateKey(input.dateKey);
    if (input.dateKey < input.todayKey) throw new Error("Capture can't date an item before today.");
  }
  if (input.startTimeOfDay != null && input.startTimeOfDay !== "" && !TIME_REGEX.test(input.startTimeOfDay)) {
    throw new Error("Time must be HH:mm");
  }

  const dayKey = noDate ? null : input.dateKey ?? input.todayKey;
  const startTimeOfDay = dayKey && input.startTimeOfDay ? input.startTimeOfDay : null;

  return prisma.action.create({
    data: {
      title,
      userId: ctx.user.id,
      priority: "P",
      reviewSetting: "ask",
      startTimeOfDay,
      ...plannedDayData({ isGathered: false }, dayKey),
      // AC-54: a brand-new action has no earlier date to freeze (PD-7a).
      firstDueKey: dayKey,
    },
    include: { tags: true },
  });
}
