/**
 * Session rhythm's schema, as a text fence over `schema.prisma` rather than a
 * rule to remember (build plan §5 SR0, card decision 4). `schema.unit.test.ts`
 * already covers the GraphQL SDL; this is the Prisma side it doesn't reach —
 * `typeDefs` is a template literal TypeScript can see into, but the columns
 * and unique keys AC-5/AC-6/AC-54/§6.3 depend on live only in `schema.prisma`,
 * which nothing typechecks.
 */

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const schemaText = readFileSync(resolve(__dirname, "../../prisma/schema.prisma"), "utf8");

describe("session rhythm enums (§6.3)", () => {
  it.each([
    ["ReviewSetting", ["ask", "dontAsk", "justToKnow"]],
    ["RhythmAnswer", ["happened", "partly", "didntHappen", "noLongerMatters"]],
    ["RhythmFollowUp", ["moved", "setAside", "letGo"]],
    ["GapChoice", ["notTracked", "fillIn"]],
  ] as const)("%s declares every member", (name, members) => {
    const match = schemaText.match(new RegExp(`enum ${name} \\{([^}]*)\\}`));
    expect(match, `enum ${name} not found in schema.prisma`).not.toBeNull();
    const body = match![1];
    for (const member of members) {
      expect(body).toMatch(new RegExp(`\\b${member}\\b`));
    }
  });
});

describe("Action gains the session rhythm columns (§6.3), without losing the done check", () => {
  function actionModelBody(): string {
    const match = schemaText.match(/model Action \{([\s\S]*?)\n\}/);
    expect(match, "model Action not found in schema.prisma").not.toBeNull();
    return match![1];
  }

  it.each([
    "reviewSetting",
    "sortOrder",
    "firstDueKey",
    "gatherKey",
  ])("declares %s", (field) => {
    expect(actionModelBody()).toMatch(new RegExp(`\\b${field}\\b`));
  });

  it("indexes (userId, tbd) and (userId, forDate), for the day-list reads", () => {
    const body = actionModelBody();
    expect(body).toMatch(/@@index\(\[userId, tbd\]\)/);
    expect(body).toMatch(/@@index\(\[userId, forDate\]\)/);
  });

  it("reviewSetting defaults to ask, so a legacy row (no backfill, AC-6) reads as askable", () => {
    expect(actionModelBody()).toMatch(/reviewSetting\s+ReviewSetting\s+@default\(ask\)/);
  });
});

describe("Interval and Routine each gain reviewSetting and sortOrder (§6.3)", () => {
  it.each(["Interval", "Routine"])("%s", (modelName) => {
    const match = schemaText.match(new RegExp(`model ${modelName} \\{([\\s\\S]*?)\\n\\}`));
    expect(match, `model ${modelName} not found`).not.toBeNull();
    const body = match![1];
    expect(body).toMatch(/\breviewSetting\b/);
    expect(body).toMatch(/\bsortOrder\b/);
  });
});

describe("the four new tables (§6.3)", () => {
  it("RhythmState: one per user (userId unique)", () => {
    const match = schemaText.match(/model RhythmState \{([\s\S]*?)\n\}/);
    expect(match).not.toBeNull();
    const body = match![1];
    for (const field of ["switchDateKey", "spacingDays", "nextDueKey", "fromBeforeShownSessionId"]) {
      expect(body).toMatch(new RegExp(`\\b${field}\\b`));
    }
    expect(body).toMatch(/userId\s+String\s+@unique/);
  });

  it("RhythmSession: at most one open per user (openForUserId unique)", () => {
    const match = schemaText.match(/model RhythmSession \{([\s\S]*?)\n\}/);
    expect(match).not.toBeNull();
    const body = match![1];
    for (const field of [
      "dateKey",
      "lookBackFromKey",
      "lookBackToKey",
      "gapFromKey",
      "gapToKey",
      "gapChoice",
      "lookBackStartedAt",
      "lookBackFinishedAt",
      "lookAheadDoneAt",
      "nextDateKey",
      "whenTime",
      "place",
      "completedAt",
      "openForUserId",
    ]) {
      expect(body).toMatch(new RegExp(`\\b${field}\\b`));
    }
    expect(body).toMatch(/openForUserId\s+String\?\s+@unique/);
  });

  it("DayRecord: one record per action per day ((actionId, dateKey) unique), action cascades", () => {
    const match = schemaText.match(/model DayRecord \{([\s\S]*?)\n\}/);
    expect(match).not.toBeNull();
    const body = match![1];
    for (const field of [
      "crossedAt",
      "crossMoved",
      "movedFromKey",
      "answer",
      "answeredAt",
      "answerSessionId",
      "followUp",
      "priorFate",
    ]) {
      expect(body).toMatch(new RegExp(`\\b${field}\\b`));
    }
    expect(body).toMatch(/@@unique\(\[actionId, dateKey\]\)/);
    expect(body).toMatch(/onDelete:\s*Cascade/);
  });

  it("RhythmGap: one per session (sessionId unique), session cascades", () => {
    const match = schemaText.match(/model RhythmGap \{([\s\S]*?)\n\}/);
    expect(match).not.toBeNull();
    const body = match![1];
    for (const field of ["fromKey", "toKey", "plannedItems", "shownAt"]) {
      expect(body).toMatch(new RegExp(`\\b${field}\\b`));
    }
    expect(body).toMatch(/sessionId\s+String\s+@unique/);
    expect(body).toMatch(/onDelete:\s*Cascade/);
  });
});

describe("placement: before the Reflect/Noticing banners", () => {
  // Noticing's own fence (noticingFences.unit.test.ts) slices from its banner
  // to EOF and expects only Noticing's models there. Session rhythm's tables
  // must sit above both the Reflect and Noticing banners, or that slice would
  // silently start including this module's tables too.
  it("RhythmGap (the last of the four tables) appears before the Reflect banner", () => {
    const gapAt = schemaText.indexOf("model RhythmGap");
    const reflectBannerAt = schemaText.indexOf("Reflect · the observer recount");
    expect(gapAt).toBeGreaterThan(-1);
    expect(reflectBannerAt).toBeGreaterThan(-1);
    expect(gapAt).toBeLessThan(reflectBannerAt);
  });
});

describe("the session views carry no totals (§6.5, SR4 card decision 8)", () => {
  // A view field holding a count is how a screen would come to show one. The
  // look-back's types are read as text from the SDL; none may hold a number.
  const sdl = readFileSync(resolve(__dirname, "../graphql/schema/typeDefs.ts"), "utf8");
  const VIEW_TYPES = ["RhythmSession", "RhythmSessionDay", "RhythmSessionItem", "RhythmGapBlock", "RhythmLookAhead", "RhythmLookAheadDay"];

  it.each(VIEW_TYPES)("type %s declares no Int or Float field", (name) => {
    const match = sdl.match(new RegExp(`type ${name} \{([^}]*)\}`));
    expect(match, `type ${name} not found in typeDefs.ts`).not.toBeNull();
    expect(match![1]).not.toMatch(/:\s*\[?(Int|Float)\b/);
  });
});
