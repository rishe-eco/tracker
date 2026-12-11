/**
 * Conversations (AA3): list, read, delete one and all, the usage record that
 * deleting leaves alone, and the owner class working whatever the switch says
 * (AC-54, AC-55, AC-56, AC-58, AC-85, API halves). Every test that starts a
 * turn awaits `settleTurns()`; none sleeps.
 */

import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearDb, createTestUser, prisma } from "../test/helpers";
import {
  assistantUser,
  del,
  delAll,
  list,
  read,
  retry,
  send,
  sessionCtx,
  usageRows,
  useFakeProviderEnv,
  useProvider,
  reply,
} from "../test/assistantTurnHelpers";
import { mutationResolvers as M } from "../graphql/resolvers/mutations";
import { queryResolvers as Q } from "../graphql/resolvers/query";
import { run } from "../scripts/assistantFeature";
import { FAKE_PLAIN_REPLY } from "../services/assistant/providers/fake";
import { ProviderError } from "../services/assistant/providers/errors";
import { PREVIEW_CHARS } from "../services/assistant/conversations";
import { settleTurns, turnRuntime } from "../services/assistant/turns";

const NOON = new Date(2026, 5, 15, 12, 0, 0);
const at = (seconds: number) => vi.setSystemTime(new Date(NOON.getTime() + seconds * 1000));

beforeEach(async () => {
  useFakeProviderEnv();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOON);
  vi.spyOn(console, "warn").mockImplementation(() => {});
  await clearDb();
});

afterEach(async () => {
  await settleTurns();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

afterAll(async () => {
  await prisma.$disconnect();
});

async function proposalIn(conversationId: string, turnId: string, userId: string) {
  return prisma.assistantProposal.create({
    data: {
      conversationId,
      turnId,
      userId,
      kind: "add_action",
      status: "undecided",
      payloadJson: '{"secret":"payload"}',
      snapshotJson: "{}",
      wordingJson: "{}",
    },
  });
}

describe("the list (AC-54)", () => {
  it("is newest first by the last message, and a new message moves a conversation to the top", async () => {
    const { ctx } = await assistantUser();
    const a = await send(ctx, "first conversation");
    await settleTurns();
    at(60);
    const b = await send(ctx, "second conversation");
    await settleTurns();
    expect((await list(ctx)).map((c: any) => c.id)).toEqual([b.id, a.id]);

    at(120);
    await send(ctx, "back in the first", { conversationId: a.id });
    await settleTurns();
    expect((await list(ctx)).map((c: any) => c.id)).toEqual([a.id, b.id]);
  });

  it("carries id, preview and the two dates, and never turns", async () => {
    const { ctx } = await assistantUser();
    await send(ctx, "hello");
    await settleTurns();
    const [row] = await list(ctx);
    expect(Object.keys(row).sort()).toEqual(["createdAt", "id", "preview", "updatedAt"]);
    expect(row.preview).toBe("hello");
    expect(new Date(row.createdAt).toISOString()).toBe(row.createdAt);
  });

  it("the preview is the first person turn, cut at 80 characters, not the reply and not a later message", async () => {
    const { ctx } = await assistantUser();
    const long = "الف".repeat(40) + "x".repeat(40) + "TAIL";
    const sent = await send(ctx, long);
    await settleTurns();
    at(10);
    await send(ctx, "a later message", { conversationId: sent.id });
    await settleTurns();
    const [row] = await list(ctx);
    expect(Array.from(row.preview)).toHaveLength(PREVIEW_CHARS);
    expect(row.preview).toBe(Array.from(long).slice(0, PREVIEW_CHARS).join(""));
    expect(row.preview).not.toContain("TAIL");
  });

  it("holds only the caller's own, and is empty for a person with none", async () => {
    const { ctx } = await assistantUser();
    const other = await assistantUser("b@example.com");
    await send(other.ctx, "theirs");
    await settleTurns();
    expect(await list(ctx)).toEqual([]);
    await send(ctx, "mine");
    await settleTurns();
    expect((await list(ctx)).map((c: any) => c.preview)).toEqual(["mine"]);
  });
  it("reads one row per conversation for the previews, never every message (verify AA3)", async () => {
    // Prisma's `distinct` sends no DISTINCT to SQLite: it reads every matching row and drops the rest in the engine.
    const { ctx } = await assistantUser();
    const c = await send(ctx, "first");
    await settleTurns();
    at(10);
    await send(ctx, "second", { conversationId: c.id });
    await settleTurns();
    const many = vi.spyOn(prisma.assistantTurn, "findMany");
    const first = vi.spyOn(prisma.assistantTurn, "findFirst");
    expect((await list(ctx)).map((r: any) => r.preview)).toEqual(["first"]);
    for (const [args] of many.mock.calls) expect((args as any)?.take).toBe(1);
    expect(many.mock.calls.length + first.mock.calls.length).toBeGreaterThan(0);
  });
});

describe("reading one (AC-54, AC-85)", () => {
  it("returns the turns in order with the wire fields, and pending false when settled", async () => {
    const { ctx } = await assistantUser();
    const sent = await send(ctx, "one");
    await settleTurns();
    at(5);
    await send(ctx, "two", { conversationId: sent.id });
    await settleTurns();
    const c = await read(ctx, sent.id);
    expect(c.turns.map((t: any) => [t.role, t.text])).toEqual([
      ["person", "one"],
      ["assistant", FAKE_PLAIN_REPLY],
      ["person", "two"],
      ["assistant", FAKE_PLAIN_REPLY],
    ]);
    expect(c.pending).toBe(false);
    expect(Object.keys(c).sort()).toEqual(["createdAt", "id", "pending", "turns", "updatedAt"]);
    for (const t of c.turns) expect(Object.keys(t).sort()).toEqual(["createdAt", "failureCode", "id", "replyToTurnId", "role", "status", "text"]);
  });

  it("a null id is the latest by last message, and null when there is none", async () => {
    const { ctx } = await assistantUser();
    expect(await read(ctx, null)).toBeNull();
    const a = await send(ctx, "a");
    await settleTurns();
    at(30);
    const b = await send(ctx, "b");
    await settleTurns();
    expect((await read(ctx, null)).id).toBe(b.id);
    at(60);
    await send(ctx, "again", { conversationId: a.id });
    await settleTurns();
    expect((await read(ctx, null)).id).toBe(a.id);
  });

  it("hides a failure that was retried, and shows one that wasn't, with its code", async () => {
    const { ctx } = await assistantUser();
    useProvider(async () => {
      throw new ProviderError("PROVIDER_RATE_LIMITED", 429);
    });
    const sent = await send(ctx, "hello");
    await settleTurns();
    const shown = await read(ctx, sent.id);
    expect(shown.turns[1]).toMatchObject({ status: "failed", failureCode: "PROVIDER_RATE_LIMITED" });

    useProvider(async () => reply("fine"));
    await retry(ctx, shown.turns[1].id);
    await settleTurns();
    const after = await read(ctx, sent.id);
    expect(after.turns.map((t: any) => [t.role, t.status])).toEqual([
      ["person", "done"],
      ["assistant", "done"],
    ]);
    // hidden in the panel, kept in the database (PD-15)
    expect(await prisma.assistantTurn.count({ where: { conversationId: sent.id } })).toBe(3);
  });

  it("another person's id and an unknown id are Not found, the same way", async () => {
    const { ctx } = await assistantUser();
    const other = await assistantUser("b@example.com");
    const theirs = await send(other.ctx, "theirs");
    await settleTurns();
    await expect(read(ctx, theirs.id)).rejects.toThrow("Not found");
    await expect(read(ctx, "no-such-id")).rejects.toThrow("Not found");
  });
});

describe("deleting (AC-55, AC-56)", () => {
  it("deletes one conversation with its turns and proposals, payloads included, and leaves the others and the usage record", async () => {
    const { user, ctx } = await assistantUser();
    const a = await send(ctx, "delete me");
    await settleTurns();
    const b = await send(ctx, "keep me");
    await settleTurns();
    const [, aReply] = await prisma.assistantTurn.findMany({ where: { conversationId: a.id }, orderBy: { createdAt: "asc" } });
    await proposalIn(a.id, aReply.id, user.id);
    const usageBefore = await usageRows(user.id);

    expect(await del(ctx, a.id)).toBe(true);

    expect(await prisma.assistantConversation.findUnique({ where: { id: a.id } })).toBeNull();
    expect(await prisma.assistantTurn.count({ where: { conversationId: a.id } })).toBe(0);
    expect(await prisma.assistantProposal.count()).toBe(0);
    expect(await prisma.assistantTurn.count({ where: { conversationId: b.id } })).toBe(2);
    expect((await list(ctx)).map((c: any) => c.id)).toEqual([b.id]);
    expect(await usageRows(user.id)).toEqual(usageBefore);
    await expect(read(ctx, a.id)).rejects.toThrow("Not found");
  });

  it("another person's conversation can't be deleted, and an unknown id is Not found", async () => {
    const { ctx } = await assistantUser();
    const other = await assistantUser("b@example.com");
    const theirs = await send(other.ctx, "theirs");
    await settleTurns();
    await expect(del(ctx, theirs.id)).rejects.toThrow("Not found");
    await expect(del(ctx, "no-such-id")).rejects.toThrow("Not found");
    expect(await prisma.assistantTurn.count({ where: { conversationId: theirs.id } })).toBe(2);
  });

  it("delete all removes every conversation, turn and proposal of the account, no one else's, and leaves the usage record", async () => {
    const { user, ctx } = await assistantUser();
    const other = await assistantUser("b@example.com");
    const a = await send(ctx, "one");
    await settleTurns();
    await send(ctx, "two");
    await settleTurns();
    const theirs = await send(other.ctx, "theirs");
    await settleTurns();
    const [, aReply] = await prisma.assistantTurn.findMany({ where: { conversationId: a.id }, orderBy: { createdAt: "asc" } });
    await proposalIn(a.id, aReply.id, user.id);
    const usageBefore = await usageRows(user.id);

    expect(await delAll(ctx)).toBe(true);

    expect(await prisma.assistantConversation.count({ where: { userId: user.id } })).toBe(0);
    expect(await prisma.assistantTurn.count({ where: { userId: user.id } })).toBe(0);
    expect(await prisma.assistantProposal.count({ where: { userId: user.id } })).toBe(0);
    expect(await list(ctx)).toEqual([]);
    expect(await usageRows(user.id)).toEqual(usageBefore);
    expect(await prisma.assistantTurn.count({ where: { conversationId: theirs.id } })).toBe(2);
    // and deleting with nothing to delete is fine
    expect(await delAll(ctx)).toBe(true);
  });
});

describe("the owner class works whatever the switch says (AC-58, AC-85), and calls no provider", () => {
  async function conversationThenSwitchOff(email = "a@example.com") {
    const { user, ctx } = await assistantUser(email);
    const sent = await send(ctx, "kept");
    await settleTurns();
    return { user, ctx, id: sent.id };
  }

  const states: Array<[string, (userId: string) => Promise<void>]> = [
    [
      "switched off",
      async (userId) => {
        await (M.setAssistantOn as any)(null, { on: false }, sessionCtx(userId));
      },
    ],
    [
      "consent withdrawn",
      async (userId) => {
        await (M.withdrawAssistantConsent as any)(null, {}, sessionCtx(userId));
      },
    ],
    [
      "allowance revoked",
      async () => {
        vi.spyOn(console, "log").mockImplementation(() => {});
        expect(await run(["revoke", "--email", "a@example.com", "--key", "assistant"], prisma)).toBe(0);
      },
    ],
    [
      "no provider on the server",
      async () => {
        vi.stubEnv("ASSISTANT_PROVIDER", "");
      },
    ],
  ];

  it.each(states)("%s: list, read, latest and delete one all work, with no provider resolved", async (_name, turnOff) => {
    const { user, ctx, id } = await conversationThenSwitchOff();
    const second = await send(ctx, "second");
    await settleTurns();
    await turnOff(user.id);
    const resolve = vi.spyOn(turnRuntime, "resolveProvider");

    expect((await list(ctx)).map((c: any) => c.id).sort()).toEqual([id, second.id].sort());
    expect((await read(ctx, id)).turns).toHaveLength(2);
    expect((await read(ctx, null)).id).toBe(second.id);
    expect(await del(ctx, id)).toBe(true);
    expect(await delAll(ctx)).toBe(true);
    expect(await list(ctx)).toEqual([]);
    expect(resolve).not.toHaveBeenCalled();
  });

  it("an account that was never allowed lists nothing and deletes nothing, without an error", async () => {
    const stranger = await createTestUser({ email: "never@example.com" });
    const ctx = sessionCtx(stranger.id);
    expect(await list(ctx)).toEqual([]);
    expect(await read(ctx, null)).toBeNull();
    expect(await delAll(ctx)).toBe(true);
  });

  it("an API token is refused ASSISTANT_SESSION_ONLY on each, and no user is Unauthorized", async () => {
    const { user, id } = await conversationThenSwitchOff();
    const token = { prisma, user: { id: user.id }, auth: { kind: "apiToken", tokenId: "t", scope: "write" } };
    const calls: Array<(c: any) => Promise<unknown>> = [
      (c) => list(c),
      (c) => read(c, id),
      (c) => del(c, id),
      (c) => delAll(c),
    ];
    for (const call of calls) {
      const err: any = await call(token).catch((e: any) => e);
      expect(err.extensions?.code).toBe("ASSISTANT_SESSION_ONLY");
      await expect(call({ prisma, user: null, auth: null })).rejects.toThrow("Unauthorized");
    }
    expect(await prisma.assistantConversation.count({ where: { id } })).toBe(1);
  });

  it("the resolvers are the same functions the guard table names", () => {
    for (const name of ["assistantConversations", "assistantConversation"]) expect(typeof (Q as any)[name]).toBe("function");
    for (const name of ["deleteAssistantConversation", "deleteAllAssistantConversations", "sendAssistantMessage", "retryAssistantTurn"]) {
      expect(typeof (M as any)[name]).toBe("function");
    }
  });
});

describe("reading a lost turn", () => {
  it("marks it for the person who reads, and counts a failed turn on the day it was counted", async () => {
    const { user, ctx } = await assistantUser();
    const sent = await send(ctx, "hello");
    // Simulate a restart: the turn row is pending and no run is attached to it.
    await settleTurns();
    await prisma.assistantTurn.updateMany({
      where: { conversationId: sent.id, role: "assistant" },
      data: { status: "pending", text: null, durationMs: null, provider: null, model: null, toolRounds: null },
    });
    at(95);
    const lost = await read(ctx, sent.id);
    expect(lost.turns[1]).toMatchObject({ status: "failed", failureCode: "TURN_LOST" });
    expect(await usageRows(user.id)).toMatchObject([{ failedTurns: 1, messagesSent: 1, turnsStarted: 1 }]);
  });

  it("doesn't move the conversation up the list: marking a lost turn isn't a message (verify AA3)", async () => {
    const { ctx } = await assistantUser();
    const old = await send(ctx, "old");
    await settleTurns();
    await prisma.assistantTurn.updateMany({
      where: { conversationId: old.id, role: "assistant" },
      data: { status: "pending", text: null, durationMs: null, provider: null, model: null, toolRounds: null },
    });
    at(30);
    const fresh = await send(ctx, "fresh");
    await settleTurns();
    expect((await list(ctx)).map((c: any) => c.id)).toEqual([fresh.id, old.id]);
    at(200);
    expect((await read(ctx, old.id)).turns[1].failureCode).toBe("TURN_LOST");
    expect((await list(ctx)).map((c: any) => c.id)).toEqual([fresh.id, old.id]);
    expect((await read(ctx, null)).id).toBe(fresh.id);
  });
});
