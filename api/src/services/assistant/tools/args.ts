/**
 * Argument checks shared by the read tools. A bad argument throws one error
 * class, `ToolArgumentError`, with a short code; AA4's turn turns it into a
 * corrective tool result. (Not an `ApolloError`: nothing here is a GraphQL
 * response.)
 */
import { addDays, isValidDateKey } from "../../rhythm/days";

export type ToolArgumentCode = "BAD_ARGUMENT" | "BAD_DATE_KEY" | "RANGE_TOO_LONG" | "LIMIT_TOO_LARGE";

export class ToolArgumentError extends Error {
  readonly code: ToolArgumentCode;
  constructor(code: ToolArgumentCode, message: string) {
    super(message);
    this.name = "ToolArgumentError";
    this.code = code;
  }
}

export const MAX_RANGE_DAYS = 92;
export const MAX_LIMIT = 100;
export const DEFAULT_LIMIT = 50;

export type Args = Record<string, unknown>;

/** The arguments as an object holding only the keys the tool lists. */
export function checkArgs(args: unknown, allowed: readonly string[]): Args {
  if (args === undefined || args === null) return {};
  if (typeof args !== "object" || Array.isArray(args)) throw new ToolArgumentError("BAD_ARGUMENT", "Arguments must be an object.");
  for (const key of Object.keys(args)) {
    if (!allowed.includes(key)) throw new ToolArgumentError("BAD_ARGUMENT", `Unknown argument: ${key}.`);
  }
  return args as Args;
}

export function stringArg(args: Args, key: string, required: true): string;
export function stringArg(args: Args, key: string, required?: false): string | undefined;
export function stringArg(args: Args, key: string, required = false): string | undefined {
  const v = args[key];
  if (v === undefined || v === null) {
    if (required) throw new ToolArgumentError("BAD_ARGUMENT", `${key} is required.`);
    return undefined;
  }
  if (typeof v !== "string" || v.length === 0 || v.length > 200) throw new ToolArgumentError("BAD_ARGUMENT", `${key} must be a short string.`);
  return v;
}

export function boolArg(args: Args, key: string): boolean {
  const v = args[key];
  if (v === undefined || v === null) return false;
  if (typeof v !== "boolean") throw new ToolArgumentError("BAD_ARGUMENT", `${key} must be true or false.`);
  return v;
}

export function enumArg<T extends string>(args: Args, key: string, values: readonly T[], required: boolean): T | undefined {
  const v = stringArg(args, key, required as false);
  if (v === undefined) return undefined;
  if (!(values as readonly string[]).includes(v)) throw new ToolArgumentError("BAD_ARGUMENT", `${key} must be one of: ${values.join(", ")}.`);
  return v as T;
}

/** A row count: absent is the default, over 100 or not a whole number from 1 is refused. */
export function limitArg(args: Args): number {
  const v = args.limit;
  if (v === undefined || v === null) return DEFAULT_LIMIT;
  if (typeof v !== "number" || !Number.isInteger(v) || v < 1) throw new ToolArgumentError("BAD_ARGUMENT", "limit must be a whole number from 1.");
  if (v > MAX_LIMIT) throw new ToolArgumentError("LIMIT_TOO_LARGE", `limit is at most ${MAX_LIMIT}.`);
  return v;
}

export function dateArg(args: Args, key: string, required: boolean): string | undefined {
  const v = args[key];
  if (v === undefined || v === null) {
    if (required) throw new ToolArgumentError("BAD_ARGUMENT", `${key} is required.`);
    return undefined;
  }
  if (!isValidDateKey(v)) throw new ToolArgumentError("BAD_DATE_KEY", `${key} must be a real date, YYYY-MM-DD.`);
  return v;
}

/** Both ends or neither (or only what `required` allows); the span is at most 92 days. */
export function rangeArgs(args: Args, required: boolean): { from: string; to: string } | undefined {
  const from = dateArg(args, "fromDate", required);
  const to = dateArg(args, "toDate", required);
  if (from === undefined && to === undefined) return undefined;
  if (from === undefined || to === undefined) throw new ToolArgumentError("BAD_ARGUMENT", "Give both fromDate and toDate, or neither.");
  if (to < from) throw new ToolArgumentError("BAD_ARGUMENT", "toDate is before fromDate.");
  if (addDays(from, MAX_RANGE_DAYS) < to) throw new ToolArgumentError("RANGE_TOO_LONG", `The range is at most ${MAX_RANGE_DAYS} days.`);
  return { from, to };
}

/** A JSON string column read as JSON; null when absent or not JSON. */
export function parseJson(text: string | null | undefined): unknown {
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** The JSON Schema of a tool's arguments: `additionalProperties: false`, except a tool with none, which is the bare object. */
export function schema(properties: Record<string, unknown> = {}, required: string[] = []): Record<string, unknown> {
  if (Object.keys(properties).length === 0) return { type: "object", properties: {} };
  return { type: "object", properties, ...(required.length ? { required } : {}), additionalProperties: false };
}

export const LIMIT_PROP = { type: "integer", minimum: 1, maximum: MAX_LIMIT, description: `Most rows to return (default ${DEFAULT_LIMIT}, at most ${MAX_LIMIT}).` };
export const DATE_PROP = (what: string) => ({ type: "string", description: `${what}, YYYY-MM-DD.` });
