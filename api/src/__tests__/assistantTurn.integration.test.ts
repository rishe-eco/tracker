/**
 * The turn (AA3): AC-20, AC-25, AC-27, AC-72, and the API halves of AC-74 and
 * AC-76. Resolvers are called directly with a session context and the fake
 * provider; a test that needs a failure, a hang or a spy replaces the turn's
 * provider through `turnRuntime`. Every test that starts a turn awaits
 * `settleTurns()`; none sleeps. The clock is `Date`, faked.
 */

import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearDb, createTestUser, prisma } from "../test/helpers";
import {
  assistantUser,
  hangingProvider,
  read,
  reply,
  retry,
  send,
  sessionCtx,
  todayKey,
  usageRows,
  useFakeProviderEnv,
  useProvider,
} from "../test/assistantTurnHelpers";
import { mutationResolvers as M } from "../graphql/resolvers/mutations";
import { FAKE_PLAIN_REPLY } from "../services/assistant/providers/fake";
import { ProviderError } from "../services/assistant/providers/errors";
import { settleTurns, turnRuntime, HISTORY_TURNS } from "../services/assistant/turns";
import { serverDayKey } from "../services/assistant/usage";
import { addDays } from "../services/rhythm/days";

const NOON = new Date(2026, 5, 15, 12, 0, 0);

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

const turnsOf = (conversationId: string) => prisma.assistantTurn.findMany({ where: { conversationId }, orderBy: { createdAt: "asc" } });
const failingWith = (err: unknown) =>
  useProvider(async () => {
    throw err;
  });

describe("a message is stored, then answered (PD-1, AC-20)", () => {
  it("stores the person's turn and a pending assistant turn, returns at once, and the reply lands as done", async () => {
    const { user, ctx } = await assistantUser();
    const sent = await send(ctx, "hello there");

    expect(sent.pending).toBe(true);
    expect(sent.turns.map((t: any) => [t.role, t.status, t.text])).toEqual([
      ["person", "done", "hello there"],
      ["assistant", "pending", null],
    ]);
    expect(sent.turns[1].replyToTurnId).toBe(sent.turns[0].id);

    await settleTurns();
    const after = await read(ctx, sent.id);
    expect(after.pending).toBe(false);
    expect(after.turns.map((t: any) => [t.role, t.status, t.text])).toEqual([
      ["person", "done", "hello there"],
      ["assistant", "done", FAKE_PLAIN_REPLY],
    ]);
    expect(await prisma.assistantUsageDay.count({ where: { userId: user.id } })).toBe(1);
  });

  it("the stored reply records provider, model, duration and tool rounds; the wire carries none of them", async () => {
    const { ctx } = await assistantUser();
    const sent = await send(ctx, "hello");
    await settleTurns();
    const [, assistant] = await turnsOf(sent.id);
    expect(assistant).toMatchObject({ provider: "fake", model: "fake", toolRounds: 0, status: "done" });
    expect(assistant.durationMs).toBeGreaterThanOrEqual(0);
    expect(assistant.startedAt).not.toBeNull();
    expect(assistant.todayKey).toBe(todayKey());

    const wire = (await read(ctx, sent.id)).turns[1];
    expect(Object.keys(wire).sort()).toEqual(["createdAt", "failureCode", "id", "replyToTurnId", "role", "status", "text"]);
  });

  it("the duration runs from the start of the run to the reply", async () => {
    const { ctx } = await assistantUser();
    useProvider(async () => {
      vi.setSystemTime(new Date(NOON.getTime() + 4200));
      return reply("slow");
    });
    const sent = await send(ctx, "hello");
    await settleTurns();
    const [, assistant] = await turnsOf(sent.id);
    expect(assistant.durationMs).toBe(4200);
  });

  it("the turn calls the provider with a system prompt and the history, no tools, a 30 s timeout and the 60 s deadline", async () => {
    const { ctx } = await assistantUser();
    const deadlines: number[] = [];
    vi.spyOn(turnRuntime, "startDeadline").mockImplementation((ms) => {
      deadlines.push(ms);
      return () => {};
    });
    const timeouts: number[] = [];
    const used = useProvider(async () => reply("ok"));
    used.spy.mockImplementation((_email, timeoutMs) => {
      timeouts.push(timeoutMs);
      return { provider: used.provider, meta: { key: "fake", keyVar: null, testDataOnly: false } };
    });
    const first = await send(ctx, "one");
    await settleTurns();
    await send(ctx, "two", { conversationId: first.id });
    await settleTurns();

    const input = used.complete.mock.calls[1][0];
    expect(input.tools).toBeUndefined();
    expect(input.messages.map((m: any) => [m.role, m.content]).slice(1)).toEqual([
      ["user", "one"],
      ["assistant", "ok"],
      ["user", "two"],
    ]);
    expect(input.messages[0].role).toBe("system");
    expect(timeouts).toEqual([30_000, 30_000]);
    expect(deadlines).toEqual([60_000, 60_000]);
  });

  it("sends the last 40 turns only (PD-10)", async () => {
    const { user, ctx } = await assistantUser();
    const conv = await prisma.assistantConversation.create({ data: { userId: user.id } });
    for (let i = 0; i < 60; i++) {
      await prisma.assistantTurn.create({
        data: {
          conversationId: conv.id,
          userId: user.id,
          role: i % 2 === 0 ? "person" : "assistant",
          status: "done",
          text: `turn ${i}`,
          createdAt: new Date(NOON.getTime() - (100 - i) * 1000),
        },
      });
    }
    const used = useProvider(async () => reply("ok"));
    await send(ctx, "newest", { conversationId: conv.id });
    await settleTurns();
    const messages = used.complete.mock.calls[0][0].messages;
    expect(messages).toHaveLength(1 + HISTORY_TURNS);
    expect(messages[1].content).toBe("turn 21");
    expect(messages[messages.length - 1]).toEqual({ role: "user", content: "newest" });
  });

  it("a conversation's later messages share it; the first creates it (D-14)", async () => {
    const { user, ctx } = await assistantUser();
    expect(await prisma.assistantConversation.count()).toBe(0);
    const first = await send(ctx, "one");
    await settleTurns();
    const second = await send(ctx, "two", { conversationId: first.id });
    await settleTurns();
    expect(second.id).toBe(first.id);
    expect(await prisma.assistantConversation.count({ where: { userId: user.id } })).toBe(1);
    expect((await turnsOf(first.id)).map((t) => t.role)).toEqual(["person", "assistant", "person", "assistant"]);
  });

  it("stores the screen, and the item only for goal, project and action (PD-16)", async () => {
    const { ctx } = await assistantUser();
    const a = await send(ctx, "a", { context: { screen: "goal", itemId: "g-1" } });
    const b = await send(ctx, "b", { context: { screen: "today", itemId: "g-1" } });
    const c = await send(ctx, "c", { context: { screen: "action", itemId: "x".repeat(65) } });
    await settleTurns();
    const ctxJson = async (id: string) => JSON.parse((await prisma.assistantConversation.findUnique({ where: { id } }))!.contextJson!);
    expect(await ctxJson(a.id)).toEqual({ screen: "goal", itemId: "g-1" });
    expect(await ctxJson(b.id)).toEqual({ screen: "today", itemId: null });
    expect(await ctxJson(c.id)).toEqual({ screen: "action", itemId: null });
  });
});

describe("a failure is a stored turn, with a code and the time it took (AC-25, AC-20)", () => {
  it.each([
    ["PROVIDER_ERROR", new ProviderError("PROVIDER_ERROR", 500)],
    ["PROVIDER_TIMEOUT", new ProviderError("PROVIDER_TIMEOUT", null)],
    ["PROVIDER_RATE_LIMITED", new ProviderError("PROVIDER_RATE_LIMITED", 429)],
    ["MALFORMED_TOOL_CALL", new ProviderError("MALFORMED_TOOL_CALL", 200)],
    ["PROVIDER_ERROR", new Error("socket hang up")],
  ])("%s is stored as a failed turn with its duration, counted once, and nothing else is written", async (code, err) => {
    const { user, ctx } = await assistantUser();
    useProvider(async () => {
      vi.setSystemTime(new Date(NOON.getTime() + 1500));
      throw err;
    });
    const sent = await send(ctx, "hello");
    await settleTurns();

    const after = await read(ctx, sent.id);
    expect(after.pending).toBe(false);
    expect(after.turns[1]).toMatchObject({ role: "assistant", status: "failed", failureCode: code, text: null });
    const [, stored] = await turnsOf(sent.id);
    expect(stored).toMatchObject({ provider: "fake", model: "fake", durationMs: 1500, toolRounds: 0 });
    expect(await usageRows(user.id)).toMatchObject([{ messagesSent: 1, turnsStarted: 1, failedTurns: 1 }]);
    expect(await prisma.assistantProposal.count()).toBe(0);
  });

  it("a reply with no text, or with a tool call nobody offered, fails too", async () => {
    const { ctx } = await assistantUser();
    useProvider(async () => reply("   "));
    const a = await send(ctx, "hello");
    await settleTurns();
    useProvider(async () => ({ text: "x", toolCalls: [{ id: "t1", name: "foo", arguments: {} }], raw: { status: 200 } }));
    const b = await send(ctx, "hello");
    await settleTurns();
    expect((await read(ctx, a.id)).turns[1]).toMatchObject({ status: "failed", failureCode: "PROVIDER_ERROR" });
    expect((await read(ctx, b.id)).turns[1]).toMatchObject({ status: "failed", failureCode: "MALFORMED_TOOL_CALL" });
  });

  it("no provider at run time stores PROVIDER_ERROR, and the fence stores TEST_DATA_FENCE; neither makes a call", async () => {
    const { ctx } = await assistantUser();
    const spy = vi.spyOn(turnRuntime, "resolveProvider").mockReturnValue({ unavailable: "NO_PROVIDER" });
    const a = await send(ctx, "hello");
    await settleTurns();
    spy.mockReturnValue({ unavailable: "TEST_DATA_FENCE" });
    const b = await send(ctx, "hello");
    await settleTurns();

    const [, ta] = await turnsOf(a.id);
    const [, tb] = await turnsOf(b.id);
    expect(ta).toMatchObject({ status: "failed", failureCode: "PROVIDER_ERROR", provider: null, model: null });
    expect(tb).toMatchObject({ status: "failed", failureCode: "TEST_DATA_FENCE", provider: null, model: null });
  });

  it("the real fence at run time: a test-data provider for a non-.test account stores TEST_DATA_FENCE (AC-22)", async () => {
    const { ctx } = await assistantUser();
    // The send passed the guard on the fake; by the time the turn runs, the configuration is DeepSeek.
    const real = turnRuntime.resolveProvider.bind(turnRuntime);
    vi.spyOn(turnRuntime, "resolveProvider").mockImplementation((email, ms) => {
      vi.stubEnv("ASSISTANT_PROVIDER", "deepseek");
      vi.stubEnv("DEEPSEEK_API_KEY", "k");
      return real(email, ms);
    });
    const sent = await send(ctx, "hello");
    await settleTurns();
    expect((await read(ctx, sent.id)).turns[1]).toMatchObject({ status: "failed", failureCode: "TEST_DATA_FENCE" });
  });
});

describe("Retry asks again, and the message counts once (AC-74)", () => {
  it("stores no second person turn, hides the failure, counts a turn and not a message, and the new reply lands", async () => {
    const { user, ctx } = await assistantUser();
    failingWith(new ProviderError("PROVIDER_ERROR", 500));
    const sent = await send(ctx, "hello");
    await settleTurns();
    const failedId = (await read(ctx, sent.id)).turns[1].id;

    vi.restoreAllMocks();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const retried = await retry(ctx, failedId);
    expect(retried.pending).toBe(true);
    expect(retried.turns.map((t: any) => [t.role, t.status])).toEqual([
      ["person", "done"],
      ["assistant", "pending"],
    ]);
    expect(retried.turns[1].id).not.toBe(failedId);
    expect(retried.turns[1].replyToTurnId).toBe(sent.turns[0].id);
    await settleTurns();

    const after = await read(ctx, sent.id);
    expect(after.turns.map((t: any) => [t.role, t.status, t.text])).toEqual([
      ["person", "done", "hello"],
      ["assistant", "done", FAKE_PLAIN_REPLY],
    ]);
    const all = await turnsOf(sent.id);
    expect(all.filter((t) => t.role === "person")).toHaveLength(1);
    expect(all.find((t) => t.id === failedId)).toMatchObject({ status: "failed", durationMs: expect.any(Number) });
    expect(all.find((t) => t.id === failedId)!.retriedAt).not.toBeNull();
    expect(await usageRows(user.id)).toMatchObject([{ messagesSent: 1, turnsStarted: 2, failedTurns: 1 }]);
  });

  it("a failure is retried once: a second Retry of it is Not found", async () => {
    const { ctx } = await assistantUser();
    failingWith(new ProviderError("PROVIDER_ERROR", 500));
    const sent = await send(ctx, "hello");
    await settleTurns();
    const failedId = (await read(ctx, sent.id)).turns[1].id;
    useProvider(async () => reply("ok"));
    await retry(ctx, failedId);
    await settleTurns();
    await expect(retry(ctx, failedId)).rejects.toThrow("Not found");
  });

  it("refuses ASSISTANT_REPLY_PENDING while a turn is pending, and then answers once it is done", async () => {
    const { ctx } = await assistantUser();
    failingWith(new Error("boom"));
    const first = await send(ctx, "hello");
    await settleTurns();
    const failedId = (await read(ctx, first.id)).turns[1].id;

    const hang = hangingProvider();
    await send(ctx, "again", { conversationId: first.id });
    await hang.started;
    await expect(retry(ctx, failedId)).rejects.toMatchObject({ extensions: { code: "ASSISTANT_REPLY_PENDING" } });
    hang.release("done now");
    await settleTurns();
    useProvider(async () => reply("second try"));
    await retry(ctx, failedId);
    await settleTurns();
  });

  it("takes only a failed assistant turn: a done turn, a person turn, an unknown id and a stranger's turn are Not found", async () => {
    const { ctx } = await assistantUser();
    const sent = await send(ctx, "hello");
    await settleTurns();
    const done = (await read(ctx, sent.id)).turns;
    const other = await assistantUser("b@example.com");
    failingWith(new Error("boom"));
    const theirs = await send(other.ctx, "hi");
    await settleTurns();
    const theirFailed = (await read(other.ctx, theirs.id)).turns[1].id;

    for (const id of [done[1].id, done[0].id, "no-such-turn", theirFailed]) {
      await expect(retry(ctx, id), id).rejects.toThrow("Not found");
    }
    // and the stranger's failure is untouched
    expect((await prisma.assistantTurn.findUnique({ where: { id: theirFailed } }))!.retriedAt).toBeNull();
  });
});

describe("the daily cap (AC-27, AC-72)", () => {
  it("at 3, the fourth message is refused with liftsOn and no provider call, and nothing is stored", async () => {
    vi.stubEnv("ASSISTANT_DAILY_TURN_LIMIT", "3");
    const { user, ctx } = await assistantUser();
    const used = useProvider(async () => reply("ok"));
    const first = await send(ctx, "1");
    await settleTurns();
    await send(ctx, "2", { conversationId: first.id });
    await settleTurns();
    await send(ctx, "3", { conversationId: first.id });
    await settleTurns();
    expect(used.complete).toHaveBeenCalledTimes(3);

    const refused: any = await send(ctx, "4", { conversationId: first.id }).catch((e) => e);
    expect(refused.extensions).toMatchObject({ code: "ASSISTANT_DAILY_CAP", liftsOn: addDays(serverDayKey(), 1) });
    expect(used.complete).toHaveBeenCalledTimes(3);
    expect(await prisma.assistantTurn.count({ where: { conversationId: first.id } })).toBe(6);
    expect(await usageRows(user.id)).toMatchObject([{ turnsStarted: 3, messagesSent: 3 }]);
    // a new conversation is refused the same way
    await expect(send(ctx, "5")).rejects.toMatchObject({ extensions: { code: "ASSISTANT_DAILY_CAP" } });
    expect(await prisma.assistantConversation.count()).toBe(1);
  });

  it("a Retry counts as a turn, and at the cap it is refused with no provider call", async () => {
    vi.stubEnv("ASSISTANT_DAILY_TURN_LIMIT", "3");
    const { user, ctx } = await assistantUser();
    const used = failingWith(new ProviderError("PROVIDER_ERROR", 500));
    const first = await send(ctx, "1");
    await settleTurns();
    const failed1 = (await read(ctx, first.id)).turns[1].id;
    await retry(ctx, failed1); // 2
    await settleTurns();
    const failed2 = (await read(ctx, first.id)).turns.filter((t: any) => t.role === "assistant")[0].id;
    await send(ctx, "2", { conversationId: first.id }); // 3
    await settleTurns();
    expect(used.complete).toHaveBeenCalledTimes(3);
    expect(await usageRows(user.id)).toMatchObject([{ turnsStarted: 3, messagesSent: 2 }]);

    await expect(retry(ctx, failed2)).rejects.toMatchObject({ extensions: { code: "ASSISTANT_DAILY_CAP" } });
    expect(used.complete).toHaveBeenCalledTimes(3);
    expect((await prisma.assistantTurn.findUnique({ where: { id: failed2 } }))!.retriedAt).toBeNull();
  });

  it("lifts on the server's next day, and the limit is read on every call", async () => {
    vi.stubEnv("ASSISTANT_DAILY_TURN_LIMIT", "1");
    const { user, ctx } = await assistantUser();
    const first = await send(ctx, "1");
    await settleTurns();
    await expect(send(ctx, "2", { conversationId: first.id })).rejects.toMatchObject({ extensions: { code: "ASSISTANT_DAILY_CAP" } });

    vi.stubEnv("ASSISTANT_DAILY_TURN_LIMIT", "2");
    await send(ctx, "2", { conversationId: first.id });
    await settleTurns();

    vi.setSystemTime(new Date(NOON.getTime() + 24 * 3600 * 1000));
    await send(ctx, "3", { conversationId: first.id, todayKey: serverDayKey() });
    await settleTurns();
    expect((await usageRows(user.id)).map((r) => [r.dayKey, r.turnsStarted]).sort()).toEqual([
      [addDays(serverDayKey(), -1), 2],
      [serverDayKey(), 1],
    ]);
  });
});

describe("the deadline and the lost turn (PD-1, D-15)", () => {
  it("a turn that hangs is failed TURN_DEADLINE with a duration of exactly the deadline", async () => {
    const { user, ctx } = await assistantUser();
    let fire!: () => void;
    const ms: number[] = [];
    vi.spyOn(turnRuntime, "startDeadline").mockImplementation((m, onFire) => {
      ms.push(m);
      fire = onFire;
      return () => {};
    });
    const hang = hangingProvider();
    const sent = await send(ctx, "hello");
    await hang.started;
    expect((await read(ctx, sent.id)).pending).toBe(true);

    vi.setSystemTime(new Date(NOON.getTime() + 12_345)); // the clock moved; the stored duration is the deadline's
    fire();
    await settleTurns();

    expect(ms).toEqual([60_000]);
    const [, stored] = await turnsOf(sent.id);
    expect(stored).toMatchObject({ status: "failed", failureCode: "TURN_DEADLINE", durationMs: 60_000, provider: "fake", model: "fake" });
    expect(await usageRows(user.id)).toMatchObject([{ failedTurns: 1 }]);

    // the provider's late answer, after the deadline, overwrites nothing
    hang.release("too late");
    await settleTurns();
    expect((await turnsOf(sent.id))[1]).toMatchObject({ status: "failed", failureCode: "TURN_DEADLINE", text: null });
  });

  it("the deadline also aborts the call's signal, and a provider that rejects on it still reads as TURN_DEADLINE", async () => {
    const { ctx } = await assistantUser();
    let fire!: () => void;
    vi.spyOn(turnRuntime, "startDeadline").mockImplementation((_m, onFire) => ((fire = onFire), () => {}));
    let started!: () => void;
    const startedP = new Promise<void>((r) => (started = r));
    useProvider(
      (input) =>
        new Promise((_res, rej) => {
          input.signal!.addEventListener("abort", () => rej(new Error("aborted")));
          started();
        })
    );
    const sent = await send(ctx, "hello");
    await startedP;
    fire();
    await settleTurns();
    expect((await read(ctx, sent.id)).turns[1]).toMatchObject({ status: "failed", failureCode: "TURN_DEADLINE" });
  });

  it("a pending turn past 90 s reads TURN_LOST with no duration, counts a failed turn, and has Retry; a late reply overwrites nothing", async () => {
    const { user, ctx } = await assistantUser();
    const hang = hangingProvider();
    const sent = await send(ctx, "hello");
    await hang.started;

    vi.setSystemTime(new Date(NOON.getTime() + 89_000));
    expect((await read(ctx, sent.id)).turns[1].status).toBe("pending");
    vi.setSystemTime(new Date(NOON.getTime() + 91_000));
    const lost = await read(ctx, sent.id);
    expect(lost.pending).toBe(false);
    expect(lost.turns[1]).toMatchObject({ status: "failed", failureCode: "TURN_LOST", text: null });
    const [, stored] = await turnsOf(sent.id);
    expect(stored.durationMs).toBeNull();
    expect(stored.toolRounds).toBeNull();
    expect(await usageRows(user.id)).toMatchObject([{ failedTurns: 1, turnsStarted: 1 }]);
    // reading again counts nothing more
    await read(ctx, sent.id);
    expect(await usageRows(user.id)).toMatchObject([{ failedTurns: 1 }]);

    hang.release("far too late");
    await settleTurns();
    expect((await turnsOf(sent.id))[1]).toMatchObject({ failureCode: "TURN_LOST", status: "failed", text: null });

    useProvider(async () => reply("second try"));
    const again = await retry(ctx, lost.turns[1].id, { todayKey: serverDayKey() });
    expect(again.pending).toBe(true);
    await settleTurns();
    expect((await read(ctx, sent.id)).turns.map((t: any) => t.text)).toEqual(["hello", "second try"]);
  });

  it("a failure belongs to the day its turn was counted in, TURN_LOST included", async () => {
    const { user, ctx } = await assistantUser();
    const hang = hangingProvider();
    const sent = await send(ctx, "hello");
    await hang.started;
    const day1 = serverDayKey();
    vi.setSystemTime(new Date(NOON.getTime() + 36 * 3600 * 1000));
    await read(ctx, sent.id);
    const rows = await usageRows(user.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ dayKey: day1, failedTurns: 1 });
    hang.release();
    await settleTurns();
  });

  it("refuses a message in a conversation whose turn is pending, and a lost one no longer blocks", async () => {
    const { user, ctx } = await assistantUser();
    const hang = hangingProvider();
    const sent = await send(ctx, "hello");
    await hang.started;
    await expect(send(ctx, "again", { conversationId: sent.id })).rejects.toMatchObject({ extensions: { code: "ASSISTANT_REPLY_PENDING" } });
    expect(await prisma.assistantTurn.count({ where: { conversationId: sent.id } })).toBe(2);
    expect(await usageRows(user.id)).toMatchObject([{ messagesSent: 1, turnsStarted: 1 }]);

    vi.setSystemTime(new Date(NOON.getTime() + 91_000));
    useProvider(async () => reply("ok"));
    await send(ctx, "again", { conversationId: sent.id, todayKey: serverDayKey() });
    hang.release(); // the lost turn's late answer overwrites nothing
    await settleTurns();
    expect((await turnsOf(sent.id)).map((t) => [t.role, t.status])).toEqual([
      ["person", "done"],
      ["assistant", "failed"],
      ["person", "done"],
      ["assistant", "done"],
    ]);
  });
});

describe("the turn outlives the request (AC-76)", () => {
  it("a turn the client never polls completes and is stored; reopening shows the reply", async () => {
    const { ctx } = await assistantUser();
    const hang = hangingProvider();
    const sent = await send(ctx, "hello");
    await hang.started;
    // The client has left: nothing reads. The reply arrives anyway.
    hang.release("while you were away");
    await settleTurns();
    const reopened = await read(ctx, null);
    expect(reopened.id).toBe(sent.id);
    expect(reopened.pending).toBe(false);
    expect(reopened.turns.map((t: any) => t.text)).toEqual(["hello", "while you were away"]);
  });

  it("a conversation deleted mid-turn makes nothing throw: the reply and a failure both find nothing", async () => {
    const { user, ctx } = await assistantUser();
    const a = hangingProvider();
    const sentA = await send(ctx, "one");
    await a.started;
    await (M.deleteAssistantConversation as any)(null, { id: sentA.id }, ctx);
    a.release("reply to nobody");
    await settleTurns();

    const b = hangingProvider();
    const sentB = await send(ctx, "two");
    await b.started;
    await (M.deleteAllAssistantConversations as any)(null, {}, ctx);
    b.fail(new ProviderError("PROVIDER_ERROR", 500));
    await settleTurns();

    expect(await prisma.assistantConversation.count()).toBe(0);
    expect(await prisma.assistantTurn.count()).toBe(0);
    expect(sentB.id).toBeTruthy();
    // the usage record keeps what was counted when it was sent, and no failure for a turn that was deleted
    expect(await usageRows(user.id)).toMatchObject([{ messagesSent: 2, turnsStarted: 2, failedTurns: 0 }]);
  });
});

describe("what a send refuses", () => {
  it("a todayKey that isn't a Gregorian day within two days of the server's is BAD_DATE_KEY, and nothing is stored", async () => {
    const { ctx } = await assistantUser();
    for (const bad of ["1405-09-20", "2026-02-30", "15/06/2026", "", addDays(serverDayKey(), 3), addDays(serverDayKey(), -3)]) {
      await expect(send(ctx, "hello", { todayKey: bad }), bad).rejects.toMatchObject({ extensions: { code: "BAD_DATE_KEY" } });
    }
    for (const good of [addDays(serverDayKey(), 2), addDays(serverDayKey(), -2), serverDayKey()]) {
      await send(ctx, "hello", { todayKey: good });
      await settleTurns();
    }
    expect(await prisma.assistantConversation.count()).toBe(3);
  });

  it("Retry's todayKey is held to the same rule", async () => {
    const { ctx } = await assistantUser();
    failingWith(new Error("boom"));
    const sent = await send(ctx, "hello");
    await settleTurns();
    const failedId = (await read(ctx, sent.id)).turns[1].id;
    await expect(retry(ctx, failedId, { todayKey: "1405-09-20" })).rejects.toMatchObject({ extensions: { code: "BAD_DATE_KEY" } });
  });

  it("4,000 characters are accepted, counted as code points, and the 4,001st is ASSISTANT_MESSAGE_TOO_LONG", async () => {
    const { ctx } = await assistantUser();
    const ok = await send(ctx, "\u{1F600}".repeat(4000)); // 8,000 UTF-16 units, 4,000 characters
    await settleTurns();
    expect(Array.from(ok.turns[0].text)).toHaveLength(4000);
    await expect(send(ctx, "ب".repeat(4001))).rejects.toMatchObject({ extensions: { code: "ASSISTANT_MESSAGE_TOO_LONG" } });
    expect(await prisma.assistantConversation.count()).toBe(1);
  });

  it("an empty or blank message is an input error; the stored text is trimmed", async () => {
    const { ctx } = await assistantUser();
    for (const blank of ["", "   \n\t "]) {
      await expect(send(ctx, blank)).rejects.toMatchObject({ extensions: { code: "BAD_USER_INPUT" } });
    }
    const sent = await send(ctx, "  hello  ");
    await settleTurns();
    expect(sent.turns[0].text).toBe("hello");
    expect(await prisma.assistantConversation.count()).toBe(1);
  });

  it("another person's conversation is Not found, and nothing is stored there", async () => {
    const { ctx } = await assistantUser();
    const other = await assistantUser("b@example.com");
    const theirs = await send(other.ctx, "mine");
    await settleTurns();
    await expect(send(ctx, "hello", { conversationId: theirs.id })).rejects.toThrow("Not found");
    await expect(send(ctx, "hello", { conversationId: "no-such" })).rejects.toThrow("Not found");
    expect(await prisma.assistantTurn.count({ where: { conversationId: theirs.id } })).toBe(2);
  });

  it("is the on class: off, unconsented, unallowed and API-token callers are refused before anything is stored", async () => {
    const stranger = await createTestUser({ email: "c@example.com" });
    await expect(send(sessionCtx(stranger.id), "hi")).rejects.toMatchObject({ extensions: { code: "ASSISTANT_OFF", reason: "NOT_ALLOWED" } });
    const allowedOnly = await assistantUser("d@example.com", { consented: false });
    await expect(send(allowedOnly.ctx, "hi")).rejects.toMatchObject({ extensions: { code: "ASSISTANT_OFF", reason: "NOT_ON" } });
    const { user, ctx } = await assistantUser();
    await expect(send({ ...ctx, auth: { kind: "apiToken", tokenId: "t", scope: "write" } }, "hi")).rejects.toMatchObject({
      extensions: { code: "ASSISTANT_SESSION_ONLY" },
    });
    expect(await prisma.assistantConversation.count({ where: { userId: user.id } })).toBe(0);
    expect(await prisma.assistantUsageDay.count()).toBe(0);
  });
});

describe("the conversation's updatedAt moves with its last message", () => {
  it("send and the stored reply both touch the conversation", async () => {
    const { ctx } = await assistantUser();
    const hang = hangingProvider();
    const sent = await send(ctx, "hello");
    await hang.started;
    const t1 = new Date(NOON.getTime() + 5000);
    vi.setSystemTime(t1);
    hang.release("ok");
    await settleTurns();
    const row = await prisma.assistantConversation.findUnique({ where: { id: sent.id } });
    expect(row!.updatedAt.getTime()).toBe(t1.getTime());
  });
});
