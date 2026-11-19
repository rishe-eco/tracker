/**
 * The session's calendar file (build plan §5 SR7, AC-47, spec §2.2 #13, D-20):
 * pure text in, text out. Nothing here depends on today's date: the clock and
 * the UID are arguments.
 */
import { describe, it, expect } from "vitest";
import { buildIcs, escapeIcsText, foldIcsLine } from "~/lib/ics";

const NOW = new Date(Date.UTC(2026, 11, 1, 9, 30, 5));
const encoder = new TextEncoder();

/** The content lines with folds undone. */
function unfold(text: string): string[] {
  return text.replace(/\r\n /g, "").split("\r\n").filter((l) => l !== "");
}
const physical = (text: string) => text.split("\r\n").filter((l) => l !== "");
const prop = (text: string, name: string) => unfold(text).find((l) => l.startsWith(`${name}:`) || l.startsWith(`${name};`));

describe("buildIcs: a timed event", () => {
  const text = buildIcs({
    dateKey: "2026-12-03",
    time: "19:00",
    place: "kitchen table",
    summary: "Tracker session",
    now: NOW,
    uid: "fixed-uid",
  });

  it("is one VEVENT in one VCALENDAR, CRLF throughout", () => {
    expect(text.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(text.endsWith("END:VEVENT\r\nEND:VCALENDAR\r\n")).toBe(true);
    expect(text.match(/BEGIN:VEVENT/g)).toHaveLength(1);
    expect(text.replace(/\r\n/g, "")).not.toMatch(/[\r\n]/);
  });

  it("starts at the local time for 30 minutes: no Z and no TZID on DTSTART", () => {
    expect(prop(text, "DTSTART")).toBe("DTSTART:20261203T190000");
    expect(prop(text, "DURATION")).toBe("DURATION:PT30M");
    expect(text).not.toMatch(/TZID/);
    expect(text).not.toMatch(/DTEND/);
  });

  it("stamps UTC, titles the event and names the place", () => {
    expect(prop(text, "DTSTAMP")).toBe("DTSTAMP:20261201T093005Z");
    expect(prop(text, "SUMMARY")).toBe("SUMMARY:Tracker session");
    expect(prop(text, "LOCATION")).toBe("LOCATION:kitchen table");
    expect(prop(text, "UID")).toBe("UID:fixed-uid");
  });
});

describe("buildIcs: an all-day event", () => {
  it("is a DATE with no duration, and no location without a place", () => {
    const text = buildIcs({ dateKey: "2026-12-03", summary: "Tracker session", now: NOW });
    expect(prop(text, "DTSTART")).toBe("DTSTART;VALUE=DATE:20261203");
    expect(text).not.toMatch(/DURATION/);
    expect(text).not.toMatch(/LOCATION/);
    expect(text).not.toMatch(/TZID/);
  });

  it("treats an empty or blank time and place as absent", () => {
    const text = buildIcs({ dateKey: "2026-12-03", time: "", place: "   ", summary: "x", now: NOW });
    expect(prop(text, "DTSTART")).toBe("DTSTART;VALUE=DATE:20261203");
    expect(text).not.toMatch(/LOCATION/);
  });

  it("refuses a day that isn't a date key", () => {
    expect(() => buildIcs({ dateKey: "3 Dec", summary: "x", now: NOW })).toThrow(/date key/);
  });
});

describe("buildIcs: escaping (RFC 5545 §3.3.11)", () => {
  it("escapes backslash, semicolon, comma and newlines in SUMMARY and LOCATION", () => {
    const text = buildIcs({
      dateKey: "2026-12-03",
      summary: "a;b,c\\d",
      place: "Café, room 2; floor\\1\nback\r\nlast",
      now: NOW,
    });
    expect(prop(text, "SUMMARY")).toBe("SUMMARY:a\\;b\\,c\\\\d");
    expect(prop(text, "LOCATION")).toBe("LOCATION:Café\\, room 2\\; floor\\\\1\\nback\\nlast");
  });

  it("escapes the backslash first, so an escape isn't escaped twice", () => {
    expect(escapeIcsText("\\;")).toBe("\\\\\\;");
  });
});

describe("folding by octets (AC-47, trap 1)", () => {
  it("leaves a line of exactly 75 octets alone and folds one of 76", () => {
    expect(foldIcsLine("x".repeat(75))).toBe("x".repeat(75));
    expect(foldIcsLine("x".repeat(76))).toBe(`${"x".repeat(75)}\r\n x`);
  });

  it("folds a Persian place by UTF-8 octets, never inside a character, and unfolds to the original", () => {
    // Two bytes a letter: a fold at 75 characters would run to about 150 octets.
    const place = "کتابخانهٔ مرکزی، طبقهٔ دوم، کنار پنجره، میز بزرگ پشت قفسه‌های کتاب‌های قدیمی";
    const text = buildIcs({ dateKey: "2026-12-03", time: "19:00", place, summary: "نشست Tracker", now: NOW });
    const lines = physical(text);
    for (const line of lines) expect(encoder.encode(line).length).toBeLessThanOrEqual(75);
    const folded = lines.filter((l) => l.startsWith(" "));
    expect(folded.length).toBeGreaterThan(1);
    // A fold by characters would have let some line hold 75 letters; by octets, fewer.
    expect(Math.max(...lines.map((l) => [...l].length))).toBeLessThan(75);
    // Every fold is a whole character: nothing became a replacement character.
    expect(text).not.toContain("�");
    expect(prop(text, "LOCATION")).toBe(`LOCATION:${escapeIcsText(place)}`);
    expect(prop(text, "SUMMARY")).toBe("SUMMARY:نشست Tracker");
  });

  it("never splits a four-byte character", () => {
    const line = `LOCATION:${"😀".repeat(30)}`;
    const folded = foldIcsLine(line);
    for (const part of folded.split("\r\n")) expect(encoder.encode(part).length).toBeLessThanOrEqual(75);
    expect(folded.replace(/\r\n /g, "")).toBe(line);
  });
});

describe("buildIcs: nothing personal leaves (D-20, AC-47)", () => {
  it("holds only the event's own properties: no attendee, description, organizer or item", () => {
    const text = buildIcs({ dateKey: "2026-12-03", time: "19:00", place: "home", summary: "Tracker session", now: NOW });
    const names = unfold(text).map((l) => l.split(/[:;]/)[0]);
    expect(names).toEqual([
      "BEGIN",
      "VERSION",
      "PRODID",
      "CALSCALE",
      "BEGIN",
      "UID",
      "DTSTAMP",
      "DTSTART",
      "DURATION",
      "SUMMARY",
      "LOCATION",
      "END",
      "END",
    ]);
  });

  it("two files for the same session have different random UIDs, with no id in them", () => {
    const input = { dateKey: "2026-12-03", summary: "Tracker session", now: NOW };
    const a = prop(buildIcs(input), "UID")!;
    const b = prop(buildIcs(input), "UID")!;
    expect(a).not.toBe(b);
    expect(a).toMatch(/^UID:[0-9a-f-]{16,}$/);
  });
});
