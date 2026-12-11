/**
 * What the assistant may see (AI assistant spec AC-11, AC-13, AC-14, AC-15).
 * Two functions decide it, and every read tool goes through both: `sight`
 * names the journals in sight, and `pass` is the one exit for what a tool
 * returns. Nothing here imports anything of Reflect, and no assistant file
 * names a Reflect model (`assistantSightFence.unit` reads the text).
 */
import type { PrismaClient } from "@prisma/client";
import { toDateKey } from "../focusPeriods";
import { normalizeEmail } from "../../utils/email";

/** The most characters of any one string a tool returns (spec §2.2 row, build plan §5 AA2). */
export const MAX_TEXT_CHARS = 2000;

export interface SightUser {
  id: string;
  email: string;
}

/**
 * The ids of the journals the assistant may read: those whose access list holds
 * the person's email and exactly one distinct email. Emails are compared trimmed
 * and lower-cased, in code: the app stores them that way (`normalizeEmail`), and
 * comparing that way here too means a row written around it still counts as the
 * same address. A journal with any second address on its list is out, archived or
 * not, and so is the default journal when it is shared. So is one with a row that
 * is exactly another account's address, though it lower-cases to the person's.
 *
 * Called on every journal read, never cached (AC-15): a journal shared between
 * two calls is gone from the second.
 */
export async function sight(prisma: PrismaClient, user: SightUser): Promise<string[]> {
  const me = normalizeEmail(user.email);
  if (!me) return [];
  // SQLite's `contains` is a case-insensitive LIKE for ASCII, so this only narrows the
  // candidates; the exact comparison below decides. A miss here hides a journal, never shows one.
  const candidates = await prisma.journal.findMany({
    where: { accessList: { some: { userEmail: { contains: me } } } },
    select: { id: true, accessList: { select: { userEmail: true } } },
  });
  const onlyMe = candidates.filter((j) => {
    const emails = new Set(j.accessList.map((a) => normalizeEmail(a.userEmail)));
    return emails.size === 1 && emails.has(me);
  });
  // Defence in depth. `register` now stores addresses normalised and the
  // `normalize_user_emails` migration fails on case-twins, but `User.email` is unique
  // case-sensitively, so a row written around both could still hold another account's
  // address in another case. A row that is exactly another account's address is that
  // account's, whatever lower-casing says.
  const raw = [...new Set(onlyMe.flatMap((j) => j.accessList.map((a) => a.userEmail)))];
  if (raw.length === 0) return [];
  const others = await prisma.user.findMany({ where: { email: { in: raw }, id: { not: user.id } }, select: { email: true } });
  const theirs = new Set(others.map((u) => u.email));
  return onlyMe.filter((j) => !j.accessList.some((a) => theirs.has(a.userEmail))).map((j) => j.id);
}

function cut(text: string): string {
  if (text.length <= MAX_TEXT_CHARS) return text;
  let out = text.slice(0, MAX_TEXT_CHARS);
  // Don't end on half of a surrogate pair.
  const last = out.charCodeAt(out.length - 1);
  if (last >= 0xd800 && last <= 0xdbff) out = out.slice(0, -1);
  return out;
}

function plain(value: unknown): unknown {
  if (value === null || value === undefined) return null;
  if (typeof value === "string") return cut(value);
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "boolean") return value;
  if (typeof value === "bigint") return Number(value);
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : toDateKey(value);
  if (Array.isArray(value)) return value.map(plain);
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) out[k] = plain(v);
    }
    return out;
  }
  return null;
}

/**
 * The one exit for every tool's return: a deep copy as plain JSON, with every
 * `Date` as `YYYY-MM-DD` and every string cut at 2,000 characters. Each handler
 * ends `return pass(…)`, which the fence test reads.
 */
export function pass<T = unknown>(result: unknown): T {
  return plain(result) as T;
}
