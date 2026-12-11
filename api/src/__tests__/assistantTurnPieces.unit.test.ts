/**
 * AA3's small pieces and its fences, read as values and as text: the server's
 * day, the cap's limit, the wire's shape (AC-20, decision on what stays off the
 * wire; D-8's enum), the pins, and that nothing written after the request is an
 * unconditional update.
 */

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi, afterEach } from "vitest";
import { type DocumentNode, type ObjectTypeDefinitionNode, type EnumTypeDefinitionNode } from "graphql";
import { typeDefs } from "../graphql/schema/typeDefs";
import { SCREEN_KEYS } from "../services/assistant/context";
import { DEEPSEEK_MODEL, MISTRAL_MODEL, modelFor } from "../services/assistant/models";
import { resolveChatProvider } from "../services/assistant/providers";
import { dailyTurnLimit, isGregorianTodayKey, liftsOn, serverDayKey } from "../services/assistant/usage";

afterEach(() => vi.unstubAllEnvs());

describe("serverDayKey (PD-23)", () => {
  it("is the process's local calendar day, whatever the UTC day is", () => {
    expect(serverDayKey(new Date(2026, 11, 31, 23, 59, 59))).toBe("2026-12-31");
    expect(serverDayKey(new Date(2027, 0, 1, 0, 0, 1))).toBe("2027-01-01");
    expect(serverDayKey(new Date(2026, 0, 5, 12))).toBe("2026-01-05");
  });

  it("liftsOn is the next server day, across a month and a year", () => {
    expect(liftsOn(new Date(2026, 11, 31, 23, 0, 0))).toBe("2027-01-01");
    expect(liftsOn(new Date(2026, 1, 28, 9, 0, 0))).toBe("2026-03-01");
  });
});

describe("the todayKey rule", () => {
  const now = new Date(2026, 5, 15, 12);
  it.each(["2026-06-13", "2026-06-14", "2026-06-15", "2026-06-16", "2026-06-17"])("%s is accepted", (key) => {
    expect(isGregorianTodayKey(key, now)).toBe(true);
  });
  it.each(["2026-06-12", "2026-06-18", "1405-03-25", "2026-02-30", "2026-6-15", "", null, 20260615])("%s is refused", (key) => {
    expect(isGregorianTodayKey(key, now)).toBe(false);
  });
});

describe("the daily limit is read on every call", () => {
  it("defaults to 100, takes a positive whole number, and ignores anything else", () => {
    vi.stubEnv("ASSISTANT_DAILY_TURN_LIMIT", "");
    expect(dailyTurnLimit()).toBe(100);
    vi.stubEnv("ASSISTANT_DAILY_TURN_LIMIT", "3");
    expect(dailyTurnLimit()).toBe(3);
    for (const bad of ["0", "-2", "1.5", "many"]) {
      vi.stubEnv("ASSISTANT_DAILY_TURN_LIMIT", bad);
      expect(dailyTurnLimit()).toBe(100);
    }
  });
});

describe("the model pins stay in models.ts (AC-20)", () => {
  it("modelFor names each provider's pin, the fake's is 'fake', and an unknown key has none", () => {
    expect(modelFor("deepseek")).toBe(DEEPSEEK_MODEL);
    expect(modelFor("mistral")).toBe(MISTRAL_MODEL);
    expect(modelFor("fake")).toBe("fake");
    expect(modelFor("telepathy")).toBeNull();
  });

  it("resolveChatProvider still takes two arguments, and a third is the call timeout", () => {
    vi.stubEnv("ASSISTANT_PROVIDER", "fake");
    expect(resolveChatProvider("a@example.com", "test")).toHaveProperty("provider");
    expect(resolveChatProvider("a@example.com", "test", 30_000)).toHaveProperty("provider");
  });
});

function definition<T>(doc: DocumentNode, kind: string, name: string): T {
  const found = doc.definitions.find((d: any) => d.kind === kind && d.name?.value === name);
  expect(found, `${name} is in the SDL`).toBeTruthy();
  return found as unknown as T;
}

describe("the wire (decision on the turn's shape, D-8)", () => {
  it("AssistantTurn carries exactly id, role, status, text, failureCode, replyToTurnId and createdAt", () => {
    const type = definition<ObjectTypeDefinitionNode>(typeDefs, "ObjectTypeDefinition", "AssistantTurn");
    expect(type.fields!.map((f) => f.name.value).sort()).toEqual(["createdAt", "failureCode", "id", "replyToTurnId", "role", "status", "text"]);
  });

  it("the conversation and its summary hold no provider, model, duration, tool rounds or context", () => {
    for (const name of ["AssistantConversation", "AssistantConversationSummary", "AssistantTurn"]) {
      const type = definition<ObjectTypeDefinitionNode>(typeDefs, "ObjectTypeDefinition", name);
      const fields = type.fields!.map((f) => f.name.value);
      for (const banned of ["provider", "model", "durationMs", "toolRounds", "contextJson", "context", "todayKey", "startedAt", "retriedAt"]) {
        expect(fields, `${name}.${banned}`).not.toContain(banned);
      }
    }
    expect(definition<ObjectTypeDefinitionNode>(typeDefs, "ObjectTypeDefinition", "AssistantConversationSummary").fields!.map((f) => f.name.value).sort()).toEqual([
      "createdAt",
      "id",
      "preview",
      "updatedAt",
    ]);
  });

  it("AssistantScreen is PD-16's keys, in order, so a path or a Reflect or journal id can't be sent", () => {
    const e = definition<EnumTypeDefinitionNode>(typeDefs, "EnumTypeDefinition", "AssistantScreen");
    expect(e.values!.map((v) => v.name.value)).toEqual([...SCREEN_KEYS]);
  });

  it("the new SDL sits in the assistant block, before the Reflect banner", () => {
    const sdl = readFileSync(resolve(__dirname, "../graphql/schema/typeDefs.ts"), "utf8");
    const reflect = sdl.indexOf("# ── Reflect ─");
    expect(reflect).toBeGreaterThan(-1);
    for (const needle of ["type AssistantTurn {", "type AssistantConversation {", "type AssistantConversationSummary {", "enum AssistantScreen {", "input AssistantContextInput {"]) {
      const at = sdl.indexOf(needle);
      expect(at, needle).toBeGreaterThan(sdl.indexOf("# ── AI assistant"));
      expect(at, needle).toBeLessThan(reflect);
    }
  });
});

describe("everything the turn writes after the request is conditional on pending", () => {
  const turns = readFileSync(resolve(__dirname, "../services/assistant/turns.ts"), "utf8");
  const code = turns.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'])\/\/.*$/gm, "$1");

  it("no assistantTurn.update( in turns.ts: every write is an updateMany with a where", () => {
    expect(code).not.toMatch(/assistantTurn\.update\(/);
    for (const m of code.matchAll(/assistantTurn\.updateMany\(\{([\s\S]*?)\}\)/g)) {
      expect(m[1]).toMatch(/where:/);
    }
  });

  it("the three writes that finish a turn name status: pending or failed in their where (planted check)", () => {
    const wheres = [...code.matchAll(/assistantTurn\.updateMany\(\{\s*where:\s*(\{[^}]*\})/g)].map((m) => m[1]);
    expect(wheres.length).toBeGreaterThanOrEqual(4);
    expect(wheres.every((w) => /status:/.test(w))).toBe(true);
    const planted = code.replace(/where: \{ id: job\.turnId, status: "pending" \}, data: \{ startedAt \}/, "where: { id: job.turnId }, data: { startedAt }");
    const plantedWheres = [...planted.matchAll(/assistantTurn\.updateMany\(\{\s*where:\s*(\{[^}]*\})/g)].map((m) => m[1]);
    expect(plantedWheres.every((w) => /status:/.test(w))).toBe(false);
  });

  it("runTurn takes the Prisma client and no request context", () => {
    expect(code).not.toMatch(/\bctx\b/);
  });
});
