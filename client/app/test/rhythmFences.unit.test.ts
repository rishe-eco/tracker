/**
 * Session rhythm's two standing fences (build plan §5 SR2, D-22, spec §4.9):
 * no count of items or days — an i18next `{{count}}` interpolation or a
 * `_one`/`_other`-style plural key — and no red, under this module's own
 * locale namespace and source files. Reads JSON and source as plain text and
 * plants a violation of each kind, like the API's `reflectFences`/
 * `noticingFences`.
 */
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, it, expect } from "vitest";

const APP_ROOT = resolve(__dirname, "..");
const EN = JSON.parse(readFileSync(resolve(APP_ROOT, "locales/en/common.json"), "utf8"));
const FA = JSON.parse(readFileSync(resolve(APP_ROOT, "locales/fa/common.json"), "utf8"));

const PLURAL_SUFFIX = /_(zero|one|two|few|many|other)$/;

/** Every leaf (key path, value) under an object, dot-joined. */
function leaves(obj: unknown, prefix = ""): Array<[string, unknown]> {
  if (obj == null || typeof obj !== "object") return [[prefix, obj]];
  return Object.entries(obj as Record<string, unknown>).flatMap(([k, v]) =>
    leaves(v, prefix ? `${prefix}.${k}` : k)
  );
}

/** Violations of the "never a count" rule over one locale tree's `rhythm` namespace. */
function countViolations(tree: Record<string, unknown>): string[] {
  const rhythm = tree.rhythm;
  if (rhythm == null) throw new Error('"rhythm" namespace is missing from the locale file.');
  const out: string[] = [];
  for (const [path, value] of leaves(rhythm, "rhythm")) {
    if (PLURAL_SUFFIX.test(path)) out.push(`plural key: ${path}`);
    if (typeof value === "string" && /\{\{\s*count\s*\}\}/.test(value)) out.push(`{{count}} in ${path}`);
  }
  return out;
}

describe("rhythmFences: no count (D-22, spec §4.9)", () => {
  it("en's rhythm namespace holds no plural key and no {{count}} interpolation", () => {
    expect(countViolations(EN)).toEqual([]);
  });

  it("fa's rhythm namespace holds no plural key and no {{count}} interpolation", () => {
    expect(countViolations(FA)).toEqual([]);
  });

  it("today.skillsDue's count was retired (PD-9): no _one/_other pair survives on it", () => {
    expect(EN.today?.skillsDue_one).toBeUndefined();
    expect(EN.today?.skillsDue_other).toBeUndefined();
    expect(FA.today?.skillsDue_one).toBeUndefined();
    expect(FA.today?.skillsDue_other).toBeUndefined();
  });

  it("the scanner sees a planted violation of each kind (a guard on the guard)", () => {
    expect(countViolations({ rhythm: { x: { today_one: "a" } } })).toEqual(["plural key: rhythm.x.today_one"]);
    expect(countViolations({ rhythm: { x: "{{count}} things" } })).toEqual(["{{count}} in rhythm.x"]);
    expect(countViolations({ rhythm: { x: "clean" } })).toEqual([]);
    expect(() => countViolations({})).toThrow(/rhythm/);
  });
});

// ─── No red (spec §4.9): the module's own component files ──────────────────

// Every file the module owns (SR7, AC-61, AC-62): its three folders, the capture
// modal's, and the calendar file's builder.
const MODULE_DIRS = ["components/today", "components/rhythm", "components/session", "components/capture"].map((d) =>
  resolve(APP_ROOT, d)
);
const MODULE_FILES = ["lib/ics.ts"].map((f) => resolve(APP_ROOT, f));
const RED_CLASS = /\bred-\d+\b|\bdestructive\b/;

/** Every `.ts`/`.tsx` file under a folder, as [path, text]. A missing folder is empty. */
function sourceFiles(dir: string): Array<[string, string]> {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name): Array<[string, string]> => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return sourceFiles(p);
    return /\.tsx?$/.test(name) ? [[p, readFileSync(p, "utf8")]] : [];
  });
}

/** Violations of "no red" over one file's text. */
function redViolations(text: string): string[] {
  return [...text.matchAll(new RegExp(RED_CLASS, "g"))].map((m) => m[0]);
}

describe("rhythmFences: no red (spec §4.9)", () => {
  const files = [...MODULE_DIRS.flatMap(sourceFiles), ...MODULE_FILES.map((p): [string, string] => [p, readFileSync(p, "utf8")])];

  it("finds the module's own files (a guard on the guard)", () => {
    const names = files.map(([p]) => p.replaceAll("\\", "/"));
    for (const part of ["components/today/", "components/rhythm/", "components/session/", "components/capture/", "lib/ics.ts"]) {
      expect(names.some((n) => n.includes(part)), part).toBe(true);
    }
  });

  it("no `red-` Tailwind class or `destructive` class in any of them", () => {
    const offenders = files.flatMap(([p, text]) => redViolations(text).map((v) => `${p}: ${v}`));
    expect(offenders).toEqual([]);
  });

  it("the scanner sees a planted violation of each kind", () => {
    expect(redViolations('className="text-red-500"')).toHaveLength(1);
    expect(redViolations('variant="destructive"')).toHaveLength(1);
    expect(redViolations('className="text-amber-600"')).toEqual([]);
  });
});

// ─── No count in the source (spec §4.9, D-22): the same files ──────────────

/** A `count` handed to `t()` is how a number reaches a surface, whatever the key. */
const COUNT_OPTION = /[{,]\s*count\s*[:,}]/;

describe("rhythmFences: no count in the module's source (AC-61)", () => {
  const files = [...MODULE_DIRS.flatMap(sourceFiles), ...MODULE_FILES.map((p): [string, string] => [p, readFileSync(p, "utf8")])];

  it("no module file passes a `count` option to a translation", () => {
    const offenders = files.filter(([, text]) => COUNT_OPTION.test(text)).map(([p]) => p);
    expect(offenders).toEqual([]);
  });

  it("the scanner sees a planted violation", () => {
    expect(COUNT_OPTION.test('t("rhythm.x", { count: items.length })')).toBe(true);
    // The shorthand passes a count just the same (verify SR7).
    expect(COUNT_OPTION.test('t("rhythm.x", { count })')).toBe(true);
    expect(COUNT_OPTION.test('t("rhythm.x", { day, count })')).toBe(true);
    expect(COUNT_OPTION.test('t("rhythm.x", { counted: 1 })')).toBe(false);
    expect(COUNT_OPTION.test('t("rhythm.x", { day })')).toBe(false);
  });
});
