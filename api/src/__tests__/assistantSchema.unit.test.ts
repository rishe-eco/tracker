/**
 * The assistant's schema, as text fences (AA0): where the block sits, that every
 * table cascades from User, and the usage model's columns (build plan §5 AA0,
 * D-3, D-12, D-23). The SDL's placement is held here too, because Reflect's and
 * Noticing's fences slice both files from their banners.
 */

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const schemaText = readFileSync(resolve(__dirname, "../../prisma/schema.prisma"), "utf8");
const sdlText = readFileSync(resolve(__dirname, "../graphql/schema/typeDefs.ts"), "utf8");

const BANNER = "// ─── AI assistant";
const MODELS = [
  "UserFeature",
  "AssistantConsent",
  "AssistantConversation",
  "AssistantTurn",
  "AssistantProposal",
  "AssistantUsageDay",
];

function modelBody(text: string, name: string): string {
  const match = text.match(new RegExp(`model ${name} \\{([\\s\\S]*?)\\n\\}`));
  expect(match, `model ${name} not found in schema.prisma`).not.toBeNull();
  return match![1];
}

/** The slice of `text` between two markers; throws if either is missing, as the other fences do. */
function between(text: string, from: string, to: string): string {
  const a = text.indexOf(from);
  const b = text.indexOf(to, a);
  if (a === -1 || b === -1) throw new Error(`Could not slice ${from} to ${to}`);
  return text.slice(a, b);
}

describe("placement (D-3)", () => {
  const slice = (text: string = schemaText) => between(text, BANNER, "// ─── Reflect · the observer recount");

  it("the block sits between session rhythm's models and the Reflect banner", () => {
    const rhythm = schemaText.indexOf("model RhythmGap");
    const banner = schemaText.indexOf(BANNER);
    const reflect = schemaText.indexOf("// ─── Reflect · the observer recount");
    const noticing = schemaText.indexOf("// ─── Impact · Noticing (Act 1)");
    expect(rhythm).toBeGreaterThan(-1);
    expect(banner).toBeGreaterThan(rhythm);
    expect(reflect).toBeGreaterThan(banner);
    expect(noticing).toBeGreaterThan(reflect);
  });

  it("every assistant model is inside it, and none is after the Reflect banner", () => {
    const block = slice();
    for (const name of MODELS) expect(block, name).toMatch(new RegExp(`model ${name} \\{`));
    const afterReflect = schemaText.slice(schemaText.indexOf("// ─── Reflect · the observer recount"));
    for (const name of MODELS) expect(afterReflect, name).not.toMatch(new RegExp(`model ${name} \\{`));
  });

  it("the check fails when a model is planted after the Reflect banner (planted once)", () => {
    const planted = schemaText + "\nmodel AssistantTurn {\n  id String @id\n}\n";
    const afterReflect = planted.slice(planted.indexOf("// ─── Reflect · the observer recount"));
    expect(afterReflect).toMatch(/model AssistantTurn \{/);
  });

  it("the SDL's assistant types sit before the Reflect banner, and the four fields above each Reflect comment", () => {
    const reflectType = sdlText.indexOf("# ── Reflect ───");
    expect(reflectType).toBeGreaterThan(-1);
    for (const type of ["type AssistantState", "type AssistantProvider"]) {
      const at = sdlText.indexOf(type);
      expect(at, type).toBeGreaterThan(-1);
      expect(at, type).toBeLessThan(reflectType);
    }
    const query = sdlText.indexOf("assistantState: AssistantState!");
    const queryReflect = sdlText.indexOf("    # ── Reflect ──\n    \"Reflect: the home.");
    expect(query).toBeGreaterThan(-1);
    expect(query).toBeLessThan(queryReflect);
    const mutation = sdlText.indexOf("setAssistantOn(");
    const mutationReflect = sdlText.indexOf("    # ── Reflect ──\n    \"Reflect: the open entry, or a new one.");
    expect(mutation).toBeGreaterThan(-1);
    expect(mutation).toBeLessThan(mutationReflect);
  });
});

describe("every table cascades from User (D-12)", () => {
  it.each(MODELS)("%s has a User relation with onDelete: Cascade, and User has the back-relation", (name) => {
    expect(modelBody(schemaText, name)).toMatch(/user\s+User\s+@relation\(fields: \[userId\], references: \[id\], onDelete: Cascade\)/);
    const user = modelBody(schemaText, "User");
    expect(user).toMatch(new RegExp(`\\b${name}\\b`));
  });

  it.each(["AssistantTurn", "AssistantProposal"])("%s cascades from its conversation too", (name) => {
    expect(modelBody(schemaText, name)).toMatch(/conversation\s+AssistantConversation\s+@relation\([^)]*onDelete: Cascade\)/);
  });
});

describe("the tables' keys and indexes (§5 AA0)", () => {
  it("UserFeature: unique per account and key; allowedAt and onAt are nullable", () => {
    const body = modelBody(schemaText, "UserFeature");
    expect(body).toMatch(/@@unique\(\[userId, key\]\)/);
    expect(body).toMatch(/allowedAt\s+DateTime\?/);
    expect(body).toMatch(/onAt\s+DateTime\?/);
  });

  it("AssistantConsent: one per user", () => {
    expect(modelBody(schemaText, "AssistantConsent")).toMatch(/userId\s+String\s+@unique/);
  });

  it("the conversation, turn and proposal indexes", () => {
    expect(modelBody(schemaText, "AssistantConversation")).toMatch(/@@index\(\[userId, updatedAt\]\)/);
    expect(modelBody(schemaText, "AssistantTurn")).toMatch(/@@index\(\[conversationId, createdAt\]\)/);
    expect(modelBody(schemaText, "AssistantProposal")).toMatch(/@@index\(\[conversationId\]\)/);
  });

  it("the proposal keeps the edit in its own nullable column, beside the proposed wording (PD-3)", () => {
    const body = modelBody(schemaText, "AssistantProposal");
    expect(body).toMatch(/editedWordingJson\s+String\?/);
    expect(body).toMatch(/wordingJson\s+String\b(?!\?)/);
    expect(body).toMatch(/refusedWhileStale\s+Boolean\s+@default\(false\)/);
  });
});

describe("AssistantUsageDay holds counts and nothing the person wrote (D-23, AC-74)", () => {
  const body = () => modelBody(schemaText, "AssistantUsageDay");

  it.each(["messagesSent", "turnsStarted", "failedTurns", "failedAccepts", "partlyAppliedAccepts"])(
    "%s is an Int defaulting to 0",
    (column) => {
      expect(body()).toMatch(new RegExp(`${column}\\s+Int\\s+@default\\(0\\)`));
    }
  );

  it("byKindJson is a String, and there is one row per account-day", () => {
    expect(body()).toMatch(/byKindJson\s+String\b/);
    expect(body()).toMatch(/@@unique\(\[userId, dayKey\]\)/);
  });

  it("has no text column, and no id column but userId", () => {
    const columns = body()
      .split("\n")
      .map((l) => l.trim().match(/^(\w+)\s+(\w+)/))
      .filter((m): m is RegExpMatchArray => !!m && !m[1].startsWith("@"))
      .map((m) => [m[1], m[2]]);
    const names = columns.map(([n]) => n);
    expect(names).not.toContain("text");
    expect(names).not.toContain("conversationId");
    expect(names).not.toContain("turnId");
    expect(names.filter((n) => /Id$/.test(n))).toEqual(["userId"]);
  });
});
