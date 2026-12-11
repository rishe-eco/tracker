/**
 * AC-11 and the static half of AC-13, as a fence read from the source text: every
 * read tool's handler returns through `pass`, and no assistant file names a Reflect
 * model. Each rule is planted once to see it fail.
 */

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { describe, expect, it } from "vitest";
import { READ_TOOLS } from "../services/assistant/tools/registry";

const SRC = resolve(__dirname, "..");

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return name === "node_modules" ? [] : sourceFiles(p);
    return /\.ts$/.test(name) ? [p] : [];
  });
}

const posix = (p: string) => relative(SRC, p).split(sep).join("/");

type Source = [path: string, text: string];
const files: Source[] = sourceFiles(SRC).map((p) => [posix(p), readFileSync(p, "utf8")]);

/** Code without its comments, so prose can't satisfy or break a rule. */
const code = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'])\/\/.*$/gm, "$1");

const READ_DIR = "services/assistant/tools/read/";
/** The handler files: everything in `tools/read/` but the two helper modules. */
const isHandlerFile = (p: string) => p.startsWith(READ_DIR) && !/\/(shared|types)\.ts$/.test(p);

/** Handler files with a `return` that doesn't go through `pass`, or none that does. */
function passViolations(list: Source[]): string[] {
  return list
    .filter(([p]) => isHandlerFile(p))
    .filter(([, t]) => {
      const c = code(t);
      const returns = c.match(/\breturn\b/g) ?? [];
      const throughPass = c.match(/\breturn\s+pass\(/g) ?? [];
      return returns.length === 0 || returns.length !== throughPass.length || !/export const handle\b/.test(c);
    })
    .map(([p]) => p);
}

const isAssistantCode = (p: string) => p.startsWith("services/assistant/") || /^graphql\/resolvers\/assistant/.test(p);

// A Reflect model as a Prisma accessor, a type, or an import of the Reflect service.
const REFLECT_MODEL =
  /\.reflect(?:Entry|Moment|Reading|State)\b|\bReflect(?:Entry|Moment|Reading|State)\b|\bPrisma\.Reflect|from\s+["'][^"']*\/reflect(?:\/[^"']*)?["']|import\s*\(\s*["'][^"']*\/reflect(?:\/[^"']*)?["']|require\s*\(\s*["'][^"']*\/reflect(?:\/[^"']*)?["']/;

function reflectViolations(list: Source[]): string[] {
  return list.filter(([p, t]) => isAssistantCode(p) && REFLECT_MODEL.test(code(t))).map(([p]) => p);
}

describe("every read tool returns through pass (AC-11)", () => {
  it("the walk reaches all sixteen handler files and the registry", () => {
    const handlers = files.filter(([p]) => isHandlerFile(p));
    expect(handlers).toHaveLength(16);
    expect(files.some(([p]) => p === "services/assistant/tools/registry.ts")).toBe(true);
  });

  it("each handler file returns only `return pass(…)`", () => {
    expect(passViolations(files)).toEqual([]);
  });

  it("the registry holds one handler per file, and wraps nothing", () => {
    const registry = files.find(([p]) => p === "services/assistant/tools/registry.ts")![1];
    const imported = [...registry.matchAll(/from "\.\/read\/(\w+)"/g)].map((m) => m[1]).filter((n) => n !== "types");
    const handlerFiles = files.filter(([p]) => isHandlerFile(p)).map(([p]) => p.slice(READ_DIR.length).replace(/\.ts$/, ""));
    expect(imported.sort()).toEqual(handlerFiles.sort());
    expect(READ_TOOLS).toHaveLength(16);
    expect(new Set(READ_TOOLS.map((t) => t.handler)).size).toBe(16);
    expect(code(registry)).not.toMatch(/\breturn\b[^;]*\bhandler\b/);
    expect(code(registry)).not.toMatch(/handler:\s*(?:async\s*)?\(/);
  });

  it("a handler that returns around pass is found (planted once)", () => {
    const bad = (body: string): Source[] => [[`${READ_DIR}listGoals.ts`, `export const handle = async () => {\n${body}\n};`]];
    expect(passViolations(bad("return { goals: [] };"))).toEqual([`${READ_DIR}listGoals.ts`]);
    expect(passViolations(bad("if (x) return pass({});\nreturn goals;"))).toEqual([`${READ_DIR}listGoals.ts`]);
    expect(passViolations(bad("return pass({});"))).toEqual([]);
    // Prose that says "return" in a comment neither satisfies nor breaks the rule.
    expect(passViolations(bad("// return the rows\nreturn pass({});"))).toEqual([]);
    // A handler file with no return at all, or a missing `handle`, fails too.
    expect(passViolations(bad("await x();"))).toEqual([`${READ_DIR}listGoals.ts`]);
    expect(passViolations([[`${READ_DIR}listGoals.ts`, "export function other() { return pass({}); }"]])).toEqual([`${READ_DIR}listGoals.ts`]);
  });
});

describe("no assistant file names a Reflect model (AC-13, static half)", () => {
  it("the walk reaches the assistant code, and the seed (which must write a Reflect entry) is outside it", () => {
    expect(files.some(([p]) => p === "services/assistant/sight.ts")).toBe(true);
    expect(files.some(([p]) => p === "scripts/seedAssistantTest.ts" && /reflectEntry/.test(code(files.find(([q]) => q === p)![1])))).toBe(true);
  });

  it("services/assistant and the assistant resolvers hold none", () => {
    expect(reflectViolations(files)).toEqual([]);
  });

  it("an accessor, a type and an import are each found (planted once)", () => {
    for (const line of [
      "const e = await prisma.reflectEntry.findMany({});",
      "await tx.reflectMoment.count();",
      "import type { ReflectEntry } from \"@prisma/client\";",
      "let r: Prisma.ReflectReadingWhereInput;",
      'import { ensureReflectState } from "../../reflect/state";',
      'const m = await import("../reflect/state");',
    ]) {
      expect(reflectViolations([["services/assistant/tools/read/listGoals.ts", line]]), line).toEqual(["services/assistant/tools/read/listGoals.ts"]);
    }
    expect(reflectViolations([["graphql/resolvers/assistantQueries.ts", "prisma.reflectState.findFirst()"]])).toEqual(["graphql/resolvers/assistantQueries.ts"]);
  });

  it("prose about Reflect, and the same line outside assistant code, are left alone", () => {
    expect(reflectViolations([["services/assistant/sight.ts", "// Nothing here reads Reflect entries.\nconst note = 'reflect';"]])).toEqual([]);
    expect(reflectViolations([["scripts/seedAssistantTest.ts", "await prisma.reflectEntry.create({});"]])).toEqual([]);
    expect(reflectViolations([["services/reflect/state.ts", "prisma.reflectState.upsert()"]])).toEqual([]);
  });
});
