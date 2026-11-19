/** Dispatched on `window` after a capture saves, with the day it landed on (null: no date); Today and SR7's look-ahead listen. */
export const CAPTURED_EVENT = "tracker:captured";
export type CapturedEventDetail = { dateKey: string | null };
