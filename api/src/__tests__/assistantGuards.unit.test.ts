/**
 * AC-5's walk, as text and as a table (AA0): every assistant operation in the
 * SDL has a guard class in PD-5's table, and no GraphQL operation writes
 * allowance (AC-2). The behaviour of each class is `assistantGuards.integration`.
 */

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { parse, print, type DocumentNode } from "graphql";
import { typeDefs } from "../graphql/schema/typeDefs";
import { queryResolvers } from "../graphql/resolvers/query";
import { mutationResolvers } from "../graphql/resolvers/mutations";
import { ASSISTANT_GUARDS } from "../services/assistant/guards";

const SRC = resolve(__dirname, "..");

/** Every Query and Mutation field whose name mentions the assistant, in a parsed SDL. */
function assistantOperations(doc: DocumentNode): string[] {
  const names: string[] = [];
  for (const def of doc.definitions) {
    if ((def.kind === "ObjectTypeDefinition" || def.kind === "ObjectTypeExtension") && (def.name.value === "Query" || def.name.value === "Mutation")) {
      for (const f of def.fields ?? []) if (/assistant/i.test(f.name.value)) names.push(f.name.value);
    }
  }
  return names;
}

/** The operations the table doesn't cover. */
const unguarded = (doc: DocumentNode, table: Record<string, string> = ASSISTANT_GUARDS) =>
  assistantOperations(doc).filter((name) => !(name in table));

describe("every assistant operation has a guard class (AC-5, PD-5)", () => {
  it("the SDL's four AA0 operations and AA3's six are there, and each is in the table", () => {
    const ops = assistantOperations(typeDefs);
    expect(ops.sort()).toEqual(
      [
        "acceptAssistantConsent",
        "assistantState",
        "setAssistantOn",
        "withdrawAssistantConsent",
        "assistantConversations",
        "assistantConversation",
        "deleteAssistantConversation",
        "deleteAllAssistantConversations",
        "sendAssistantMessage",
        "retryAssistantTurn",
      ].sort()
    );
    expect(unguarded(typeDefs)).toEqual([]);
  });

  it("the table's classes are the four of PD-5, with the operations PD-5 gives each", () => {
    expect(ASSISTANT_GUARDS).toMatchObject({
      assistantState: "state",
      setAssistantOn: "allowed",
      acceptAssistantConsent: "allowed",
      withdrawAssistantConsent: "allowed",
      assistantConversations: "owner",
      assistantConversation: "owner",
      deleteAssistantConversation: "owner",
      deleteAllAssistantConversations: "owner",
      sendAssistantMessage: "on",
      retryAssistantTurn: "on",
      decideAssistantProposal: "on",
      "POST /assistant/transcribe": "on",
    });
    expect(new Set(Object.values(ASSISTANT_GUARDS))).toEqual(new Set(["state", "allowed", "owner", "on"]));
  });

  it("a new assistant field with no entry in the table is found (planted once)", () => {
    const planted = parse(print(typeDefs).replace("assistantState: AssistantState!", "assistantState: AssistantState!\n  assistantWhisper: Boolean!"));
    expect(unguarded(planted)).toEqual(["assistantWhisper"]);
  });

  it("every operation in the table that exists in the schema has a resolver, and every assistant resolver is in the table", () => {
    const inSdl = new Set(assistantOperations(typeDefs));
    const resolvers = { ...queryResolvers, ...mutationResolvers };
    for (const name of inSdl) expect(typeof (resolvers as any)[name], name).toBe("function");
    const assistantResolvers = Object.keys(resolvers).filter((n) => /assistant/i.test(n));
    expect(assistantResolvers.filter((n) => !(n in ASSISTANT_GUARDS))).toEqual([]);
  });
});

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return name === "__tests__" || name === "node_modules" ? [] : sourceFiles(p);
    return /\.ts$/.test(name) ? [p] : [];
  });
}

describe("no GraphQL operation writes allowance (AC-2)", () => {
  const files = sourceFiles(SRC).map((p) => [relative(SRC, p), readFileSync(p, "utf8")] as const);

  it("nothing under graphql/ mentions allowedAt or allowFeature", () => {
    const hits = files.filter(([p, text]) => p.startsWith("graphql") && /allowedAt|allowFeature|revokeFeature/.test(text)).map(([p]) => p);
    expect(hits).toEqual([]);
  });

  it("only features.ts writes allowedAt, and only the two scripts call allowFeature and revokeFeature", () => {
    const writes = files.filter(([, t]) => /allowedAt\s*:/.test(t)).map(([p]) => p.replace(/\\/g, "/"));
    expect(writes).toEqual(["services/assistant/features.ts"]);
    const callers = files
      .filter(([p, t]) => p !== "services/assistant/features.ts" && /\b(allowFeature|revokeFeature)\b/.test(t))
      .map(([p]) => p.replace(/\\/g, "/"));
    // The allow script, and the `.test` seed (AA1, AC-23), which allows `assistant` for its own account.
    expect(callers.sort()).toEqual(["scripts/assistantFeature.ts", "scripts/seedAssistantTest.ts"]);
  });

  it("the SDL declares no argument or input that names allowance", () => {
    expect(print(typeDefs)).not.toMatch(/allowedAt|allowFeature/);
  });
});
