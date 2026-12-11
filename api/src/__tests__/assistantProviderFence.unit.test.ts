/**
 * AC-18, as a fence: every model call goes through the provider interface. No
 * file outside the adapters names a provider's host, and no assistant code
 * imports a provider SDK. (Clarity Lab imports the Anthropic SDK legitimately,
 * so the SDK rule reads assistant code only.) The rules are checked on text,
 * and a violation is planted once to see each fail.
 */

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = resolve(__dirname, "..");

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return name === "node_modules" ? [] : sourceFiles(p);
    return /\.ts$/.test(name) ? [p] : [];
  });
}

const posix = (p: string) => relative(SRC, p).split(sep).join("/");

const HOSTS = /api\.deepseek\.com|api\.mistral\.ai/;
const SDK_IMPORT = /(?:\bfrom\s*|\bimport\s*\(\s*|\brequire\s*\(\s*|\bimport\s+)["'](?:openai|@mistralai\/[^"']*|@anthropic-ai\/sdk)(?:\/[^"']*)?["']/;

const isAdapter = (p: string) => p.startsWith("services/assistant/providers/");
const isTest = (p: string) => p.startsWith("__tests__/");
const isAssistantCode = (p: string) =>
  p.startsWith("services/assistant/") || p === "graphql/resolvers/assistant.ts" || (p.startsWith("scripts/") && /assistant/i.test(p));

type Source = [path: string, text: string];

/** Files outside the adapters and the tests that name a provider's host. */
function hostViolations(files: Source[]): string[] {
  return files.filter(([p, t]) => !isTest(p) && !isAdapter(p) && HOSTS.test(t)).map(([p]) => p);
}

/** Assistant files that import a provider SDK. */
function sdkViolations(files: Source[]): string[] {
  return files.filter(([p, t]) => isAssistantCode(p) && SDK_IMPORT.test(t)).map(([p]) => p);
}

const files: Source[] = sourceFiles(SRC).map((p) => [posix(p), readFileSync(p, "utf8")]);

describe("the provider fence (AC-18)", () => {
  it("the walk reaches the adapters and the assistant code", () => {
    expect(files.some(([p]) => p === "services/assistant/providers/deepseek.ts")).toBe(true);
    expect(files.some(([p]) => p === "services/assistant/providers/mistral.ts")).toBe(true);
    expect(files.some(([p]) => isAssistantCode(p) && p.startsWith("scripts/"))).toBe(true);
  });

  it("the adapters, and only they, hold the provider hosts", () => {
    expect(hostViolations(files)).toEqual([]);
    const holders = files.filter(([p, t]) => !isTest(p) && HOSTS.test(t)).map(([p]) => p).sort();
    expect(holders).toEqual(["services/assistant/providers/deepseek.ts", "services/assistant/providers/mistral.ts"]);
  });

  it("no assistant code imports a provider SDK", () => {
    expect(sdkViolations(files)).toEqual([]);
  });

  it("a host named outside the adapters is found (planted once)", () => {
    const planted: Source[] = [...files, ["services/assistant/turn.ts", 'const url = "https://api.mistral.ai/v1/chat/completions";']];
    expect(hostViolations(planted)).toEqual(["services/assistant/turn.ts"]);
  });

  it("an SDK import in assistant code is found, in each form (planted once)", () => {
    for (const line of [
      'import OpenAI from "openai";',
      'import { Mistral } from "@mistralai/mistralai";',
      'import Anthropic from "@anthropic-ai/sdk";',
      'const m = require("@anthropic-ai/sdk");',
      'const m = await import("openai");',
    ]) {
      expect(sdkViolations([["services/assistant/turn.ts", line]]), line).toEqual(["services/assistant/turn.ts"]);
    }
  });

  it("the same SDK import outside assistant code is left alone (Clarity Lab)", () => {
    expect(sdkViolations([["services/skills/clarity/anthropicJudge.ts", 'import Anthropic from "@anthropic-ai/sdk";']])).toEqual([]);
  });
});
