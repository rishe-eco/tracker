/**
 * Feedback item 5's fence: every icon-only button comes through `IconButton`,
 * whose required `label` is both its screen-reader name and its tooltip. Reads
 * the source as plain text; a `<button>` or `<Button>` whose only child is one
 * icon element (optionally behind a condition) is a violation, and so is an
 * `IconButton` with an empty label.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { describe, it, expect } from "vitest";

const APP_ROOT = resolve(__dirname, "..");

const ICON_ONLY =
  /<(button|Button)\b((?:[^>{]|\{(?:[^{}]|\{[^{}]*\})*\})*)>\s*(?:\{[^{}<]*(?:\?|&&)\s*)?<([A-Z]\w*)\b[^>]*\/>\s*(?::\s*null\s*)?\}?\s*<\/\1>/g;
const EMPTY_LABEL = /<IconButton\b[^>]*\blabel=(?:""|\{""\}|\{''\})/g;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === "test" ? [] : sourceFiles(path);
    return path.endsWith(".tsx") ? [path] : [];
  });
}

/** Violations in one file's text, as `line: what`. */
export function iconButtonViolations(text: string): string[] {
  const lineOf = (i: number) => text.slice(0, i).split("\n").length;
  const out: string[] = [];
  for (const m of text.matchAll(ICON_ONLY)) out.push(`${lineOf(m.index!)}: icon-only <${m[1]}> (${m[3]}); use IconButton`);
  for (const m of text.matchAll(EMPTY_LABEL)) out.push(`${lineOf(m.index!)}: IconButton with an empty label`);
  return out;
}

describe("iconButtonFence: every icon button has a label and a tooltip (feedback item 5)", () => {
  it("no icon-only <button> or <Button> outside IconButton, and no empty label", () => {
    const found = sourceFiles(APP_ROOT)
      .filter((f) => !f.endsWith("icon-button.tsx"))
      .flatMap((f) => iconButtonViolations(readFileSync(f, "utf8")).map((v) => `${relative(APP_ROOT, f)}:${v}`));
    expect(found).toEqual([]);
  });

  it("the scanner sees a planted violation of each kind (a guard on the guard)", () => {
    expect(iconButtonViolations(`<Button size="icon" onClick={go}>\n  <Trash2 className="h-4 w-4" />\n</Button>`)).toEqual([
      "1: icon-only <Button> (Trash2); use IconButton",
    ]);
    expect(iconButtonViolations(`<button type="button" aria-label="x">{open ? <X /> : null}</button>`)).toHaveLength(1);
    expect(iconButtonViolations(`<button type="button">{busy && <Spinner />}</button>`)).toHaveLength(1);
    expect(iconButtonViolations(`<IconButton label="" onClick={go}><X /></IconButton>`)).toEqual(["1: IconButton with an empty label"]);
    expect(iconButtonViolations(`<IconButton label={t("a")}><X /></IconButton>`)).toEqual([]);
    expect(iconButtonViolations(`<Button><Plus /> Add</Button>`)).toEqual([]);
  });
});
