/**
 * The session's calendar event (spec §2.2 #13, build plan §5 SR7, AC-47): one
 * `VEVENT` built in the browser, so nothing leaves the app and no calendar
 * service is told anything. It holds the next session's day, an optional time
 * and place, and a title in the person's language. No item data goes in, no
 * session or user id either (D-20): the `UID` is random.
 *
 * Pure: the clock and the `UID` come in as arguments, so a test can pin them.
 * Dates are wire values (convention 7e): Gregorian keys, never `useAppDate`.
 */

export type IcsInput = {
  /** The day, as a Gregorian "YYYY-MM-DD" key. */
  dateKey: string;
  /** "HH:mm" for a timed event of 30 minutes; absent or empty for an all-day event. */
  time?: string | null;
  /** The event's location; absent or blank for none. */
  place?: string | null;
  /** The event's title, already in the person's language. */
  summary: string;
  /** The instant the file is made: `DTSTAMP`, in UTC. */
  now: Date;
  /** For tests. Absent, a random one is made. */
  uid?: string;
};

const CRLF = "\r\n";
/** RFC 5545 §3.1: no physical line longer than 75 octets, its CRLF aside. */
const FOLD_AT = 75;

const encoder = new TextEncoder();

/** Escapes a TEXT value: backslash, semicolon, comma and line breaks (RFC 5545 §3.3.11). */
export function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r\n|\r|\n/g, "\\n");
}

/**
 * Folds one content line at 75 octets, counted in UTF-8 and never inside a
 * character: Persian is two bytes a letter, so a fold by characters would
 * overshoot. A continuation starts with one space, which counts toward its 75.
 */
export function foldIcsLine(line: string): string {
  const parts: string[] = [];
  let current = "";
  let octets = 0;
  for (const ch of line) {
    const size = encoder.encode(ch).length;
    const limit = parts.length === 0 ? FOLD_AT : FOLD_AT - 1;
    if (octets + size > limit) {
      parts.push(current);
      current = "";
      octets = 0;
    }
    current += ch;
    octets += size;
  }
  parts.push(current);
  return parts.join(CRLF + " ");
}

const pad = (n: number, width = 2) => String(n).padStart(width, "0");

/** "20261201T093000Z": the UTC instant, for `DTSTAMP`. */
function utcStamp(d: Date): string {
  return (
    `${pad(d.getUTCFullYear(), 4)}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}` +
    `T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`
  );
}

/** A random identifier with no person in it (D-20). */
function randomUid(): string {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === "function") return c.randomUUID();
  const bytes = new Uint8Array(16);
  if (c && typeof c.getRandomValues === "function") c.getRandomValues(bytes);
  else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** The file's text: one `VCALENDAR` holding one `VEVENT`, lines ended with CRLF. */
export function buildIcs({ dateKey, time, place, summary, now, uid }: IcsInput): string {
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!day) throw new Error(`buildIcs: "${dateKey}" is not a date key.`);
  const ymd = `${day[1]}${day[2]}${day[3]}`;
  const clock = time && /^([01]\d|2[0-3]):[0-5]\d$/.test(time) ? time : null;

  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Tracker//Session//EN",
    "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT",
    `UID:${uid ?? randomUid()}`,
    `DTSTAMP:${utcStamp(now)}`,
    // A timed start is floating local time: no `Z` and no `TZID`, so the calendar reads it where the person is.
    clock ? `DTSTART:${ymd}T${clock.replace(":", "")}00` : `DTSTART;VALUE=DATE:${ymd}`,
    ...(clock ? ["DURATION:PT30M"] : []),
    `SUMMARY:${escapeIcsText(summary)}`,
  ];
  const where = place?.trim();
  if (where) lines.push(`LOCATION:${escapeIcsText(where)}`);
  lines.push("END:VEVENT", "END:VCALENDAR");

  return lines.map(foldIcsLine).join(CRLF) + CRLF;
}

/** Hands the file to the browser as a download: a `Blob` and an `<a download>`. */
export function downloadIcs(text: string, filename: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: "text/calendar;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
