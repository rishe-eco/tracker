/** `pass`: plain JSON out, dates as keys, strings cut at 2,000 characters (build plan §5 AA2). */

import { describe, expect, it } from "vitest";
import { MAX_TEXT_CHARS, pass } from "../services/assistant/sight";

describe("pass", () => {
  it("turns a Date into YYYY-MM-DD, at any depth", () => {
    expect(pass({ a: new Date("2031-03-10T23:59:59.000Z"), b: [{ c: new Date("2031-03-11T00:00:00.000Z") }] })).toEqual({ a: "2031-03-10", b: [{ c: "2031-03-11" }] });
  });

  it("copies: the result shares nothing with the input", () => {
    const input = { rows: [{ id: "a" }] };
    const out: any = pass(input);
    out.rows[0].id = "changed";
    expect(input.rows[0].id).toBe("a");
  });

  it("cuts a string over 2,000 characters, and leaves 2,000 whole", () => {
    expect((pass("x".repeat(2000)) as string).length).toBe(2000);
    expect((pass({ body: "x".repeat(2001) }) as any).body.length).toBe(MAX_TEXT_CHARS);
  });

  it("doesn't end on half a surrogate pair", () => {
    const text = "x".repeat(1999) + "😀";
    const out = pass(text) as string;
    expect(out).toBe("x".repeat(1999));
  });

  it("leaves plain JSON: no undefined, no NaN, no bigint, no invalid Date", () => {
    const out = pass({ a: undefined, b: NaN, c: 5n, d: new Date("nope"), e: null, f: false }) as Record<string, unknown>;
    expect(out).toEqual({ b: null, c: 5, d: null, e: null, f: false });
    expect(JSON.parse(JSON.stringify(out))).toEqual(out);
  });
});
