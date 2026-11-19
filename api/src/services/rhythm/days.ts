/**
 * The shared day rules (session-rhythm build plan §5 SR0's Logic).
 *
 * Every later stage that moves an action, crosses it out or answers for it
 * reads and writes through these three functions rather than touching
 * `tbd`/`forDate`/`firstDueKey` directly, so the rule stays in one place.
 */

import { dateKeyToDate, toDateKey } from "../focusPeriods";

const DATE_KEY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

/** A real calendar day: the regex, then a round-trip so "2026-02-30" is refused. */
export function isValidDateKey(key: unknown): key is string {
  if (typeof key !== "string" || !DATE_KEY_REGEX.test(key)) return false;
  const d = new Date(key + "T00:00:00.000Z");
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === key;
}

/** Throws the module's exact refusal text (build plan §6.2) on a malformed or unreal date key. */
export function assertDateKey(key: unknown): asserts key is string {
  if (!isValidDateKey(key)) throw new Error("Date must be YYYY-MM-DD");
}

/** Add N days to a dateKey "YYYY-MM-DD", return dateKey. Uses UTC noon to avoid DST. */
export function addDays(dateKey: string, n: number): string {
  const d = new Date(dateKey + "T12:00:00.000Z");
  d.setUTCDate(d.getUTCDate() + n);
  return toDateKey(d);
}

export type PlannedDayAction = {
  isGathered: boolean;
  tbd: Date | null;
  forDate: Date | null;
};

/**
 * The day an action is planned on: `forDate` for a gathered occurrence, `tbd`
 * for every other action (D-21) — never both, and never guessed from whichever
 * happens to be set. Null when the action is undated.
 */
export function plannedDayKey(action: PlannedDayAction): string | null {
  const date = action.isGathered ? action.forDate : action.tbd;
  return date ? toDateKey(date) : null;
}

/**
 * The Prisma update patch that moves an action's planned day to `key` (or
 * clears it when `key` is null). Writes `forDate` for a gathered occurrence,
 * `tbd` for every other action — the mirror of `plannedDayKey`, so a caller
 * that reads the day through one and writes it through the other can't drift.
 */
export function plannedDayData(
  action: { isGathered: boolean },
  key: string | null
): { tbd?: Date | null; forDate?: Date | null } {
  const date = key ? dateKeyToDate(key) : null;
  return action.isGathered ? { forDate: date } : { tbd: date };
}

/**
 * The `firstDueKey` to persist for an action, called with its state BEFORE any
 * change to its planned day (PD-7a, AC-54):
 *
 * - already frozen (`firstDueKey` set) → unchanged;
 * - dated before this module shipped, so never frozen, but currently has a
 *   date → that CURRENT day, frozen now, before the move overwrites it;
 * - undated → null; the caller combines this with the day being newly set,
 *   `freezeFirstDue(existing) ?? plannedDayKey(updated)`, so an action getting
 *   its first date ever gets that new date as `firstDueKey`, while one that
 *   already had one keeps the day it was first due, however many times it
 *   later moves.
 */
export function freezeFirstDue(action: { firstDueKey: string | null } & PlannedDayAction): string | null {
  return action.firstDueKey ?? plannedDayKey(action);
}
