/**
 * The turn (build plan §5 AA3, PD-1): a message is stored with a pending
 * assistant turn and the request returns; `runTurn` then runs in this process.
 * No tools and only a minimal system prompt yet (AA4).
 *
 * Everything `runTurn` writes after the request is conditional on the turn
 * still being `pending`, so a reply, a failure and TURN_LOST never overwrite
 * one another, and a conversation deleted mid-turn makes the writes find
 * nothing instead of throwing. `runTurn` takes the Prisma client, never the
 * request's context, and catches everything: an unhandled rejection would kill
 * the API.
 */
import type { PrismaClient } from "@prisma/client";
import { ensureOwned } from "../../graphql/auth";
import { dailyCap, emptyMessage, badDateKey, messageTooLong, replyPending } from "./errors";
import { modelFor } from "./models";
import { ProviderError } from "./providers/errors";
import { resolveChatProvider, type ChatProviderResolution } from "./providers";
import type { ChatMessage } from "./providers/types";
import {
  countFailedTurn,
  countTurnStarted,
  dailyTurnLimit,
  isGregorianTodayKey,
  liftsOn,
  serverDayKey,
  turnsStartedOn,
} from "./usage";

export const MAX_MESSAGE_CHARS = 4000;
export const HISTORY_TURNS = 40;
/** A pending turn this old is lost: the process restarted under it (D-15). */
export const LOST_AFTER_MS = 90_000;
/** A client's `itemId` longer than this is not an id of ours, and isn't stored. */
const MAX_ITEM_ID_LENGTH = 64;
/** The screens that carry an item (PD-16). */
const ITEM_SCREENS = ["goal", "project", "action"];

/** AA4 replaces this with the one system-prompt file. */
export const MINIMAL_SYSTEM_PROMPT =
  "You are the assistant inside Tracker, an app a person uses to plan goals, projects and daily actions. " +
  "Reply briefly and plainly, in the language the person writes in. " +
  "You can't see or change any of the person's data in this conversation yet.";

/**
 * What a test replaces: the provider (and the call timeout it is built with),
 * the deadline's length and the timer that fires it. The clock is `Date`, which
 * tests fake.
 */
export const turnRuntime = {
  callTimeoutMs: 30_000,
  deadlineMs: 60_000,
  resolveProvider(email: string | null | undefined, timeoutMs: number): ChatProviderResolution {
    return resolveChatProvider(email, undefined, timeoutMs);
  },
  /** Starts the whole-turn deadline; returns what cancels it. */
  startDeadline(ms: number, onFire: () => void): () => void {
    const timer = setTimeout(onFire, ms);
    return () => clearTimeout(timer);
  },
};

// ── The registry of running turns ────────────────────────────────────────────

const running = new Set<Promise<void>>();

/** Resolves when every turn started so far has stored its reply or its failure. For tests; nothing in the app calls it. */
export async function settleTurns(): Promise<void> {
  while (running.size) await Promise.allSettled([...running]);
}

interface TurnJob {
  turnId: string;
  conversationId: string;
  userId: string;
  replyToTurnId: string;
  createdAt: Date;
}

function launch(prisma: PrismaClient, job: TurnJob) {
  const done = new Promise<void>((resolve) => {
    setImmediate(() => {
      runTurn(prisma, job).then(resolve, resolve);
    });
  });
  running.add(done);
  void done.then(() => running.delete(done));
}

// ── Writes after the request ─────────────────────────────────────────────────

async function touchConversation(prisma: PrismaClient, conversationId: string) {
  await prisma.assistantConversation.updateMany({ where: { id: conversationId }, data: { updatedAt: new Date() } });
}

interface Failure {
  provider?: string | null;
  model?: string | null;
  /** Null for a turn lost to a restart: it has no duration. */
  durationMs: number | null;
  /** False for TURN_LOST: marking it happens when someone reads, which isn't a message, so the list's order stays put. */
  touch?: boolean;
}

/** Stores a failure on a still-pending turn and counts it on the day the turn was counted in. Returns whether this call stored it. */
async function failTurn(prisma: PrismaClient, job: TurnJob, code: string, f: Failure): Promise<boolean> {
  const res = await prisma.assistantTurn.updateMany({
    where: { id: job.turnId, status: "pending" },
    data: {
      status: "failed",
      failureCode: code,
      provider: f.provider ?? null,
      model: f.model ?? null,
      durationMs: f.durationMs,
      toolRounds: f.durationMs === null ? null : 0,
    },
  });
  if (res.count === 0) return false;
  await countFailedTurn(prisma, job.userId, serverDayKey(job.createdAt));
  if (f.touch !== false) await touchConversation(prisma, job.conversationId);
  return true;
}

/** A pending turn past `LOST_AFTER_MS` reads as a failure, TURN_LOST, with Retry (D-15). Called wherever a conversation is read or sent to. */
export async function markLostTurns(prisma: PrismaClient, where: { conversationId?: string; userId?: string }) {
  const cutoff = new Date(Date.now() - LOST_AFTER_MS);
  const lost = await prisma.assistantTurn.findMany({
    where: { ...where, role: "assistant", status: "pending", createdAt: { lt: cutoff } },
    select: { id: true, conversationId: true, userId: true, replyToTurnId: true, createdAt: true },
  });
  for (const t of lost) {
    await failTurn(prisma, { turnId: t.id, conversationId: t.conversationId, userId: t.userId, replyToTurnId: t.replyToTurnId ?? "", createdAt: t.createdAt }, "TURN_LOST", {
      durationMs: null,
      touch: false,
    });
  }
}

// ── The turn ─────────────────────────────────────────────────────────────────

const FAILURE_CODES = new Set(["PROVIDER_ERROR", "PROVIDER_TIMEOUT", "PROVIDER_RATE_LIMITED", "MALFORMED_TOOL_CALL"]);

async function history(prisma: PrismaClient, job: TurnJob): Promise<ChatMessage[] | null> {
  const person = await prisma.assistantTurn.findUnique({ where: { id: job.replyToTurnId }, select: { createdAt: true } });
  if (!person) return null;
  const turns = await prisma.assistantTurn.findMany({
    where: { conversationId: job.conversationId, status: "done", createdAt: { lte: person.createdAt } },
    orderBy: { createdAt: "desc" },
    take: HISTORY_TURNS,
    select: { role: true, text: true },
  });
  const messages: ChatMessage[] = [{ role: "system", content: MINIMAL_SYSTEM_PROMPT }];
  for (const t of turns.reverse()) {
    messages.push({ role: t.role === "person" ? "user" : "assistant", content: t.text ?? "" });
  }
  return messages;
}

async function runTurnInner(prisma: PrismaClient, job: TurnJob): Promise<void> {
  const startedAt = new Date();
  const t0 = startedAt.getTime();
  const elapsed = () => Math.max(0, Date.now() - t0);
  const began = await prisma.assistantTurn.updateMany({ where: { id: job.turnId, status: "pending" }, data: { startedAt } });
  if (began.count === 0) return;

  const user = await prisma.user.findUnique({ where: { id: job.userId }, select: { email: true } });
  const resolution = turnRuntime.resolveProvider(user?.email, turnRuntime.callTimeoutMs);
  if ("unavailable" in resolution) {
    // Switched off or fenced since the request: nothing is called.
    await failTurn(prisma, job, resolution.unavailable === "TEST_DATA_FENCE" ? "TEST_DATA_FENCE" : "PROVIDER_ERROR", { durationMs: elapsed() });
    return;
  }
  const providerKey = resolution.meta.key;
  const model = modelFor(providerKey);
  const fail = (code: string, durationMs: number) => failTurn(prisma, job, code, { provider: providerKey, model, durationMs });

  const messages = await history(prisma, job);
  if (!messages) return;

  // The 60 s deadline stops the clock at exactly `deadlineMs` (decision 4). The
  // race covers a provider that ignores the signal.
  const controller = new AbortController();
  let deadlineHit = false;
  let hitDeadline!: (v: "deadline") => void;
  const deadline = new Promise<"deadline">((resolve) => (hitDeadline = resolve));
  const cancel = turnRuntime.startDeadline(turnRuntime.deadlineMs, () => {
    deadlineHit = true;
    controller.abort();
    hitDeadline("deadline");
  });
  try {
    const call = resolution.provider.complete({ messages, signal: controller.signal });
    call.catch(() => {}); // a call that loses the race may reject later
    const result = await Promise.race([call, deadline]);
    if (result === "deadline") {
      await fail("TURN_DEADLINE", turnRuntime.deadlineMs);
      return;
    }
    // No tools are offered yet, so a tool call is a malformed one; and a reply with no text can't be shown.
    if (result.toolCalls.length > 0) {
      await fail("MALFORMED_TOOL_CALL", elapsed());
      return;
    }
    if (!result.text.trim()) {
      await fail("PROVIDER_ERROR", elapsed());
      return;
    }
    const stored = await prisma.assistantTurn.updateMany({
      where: { id: job.turnId, status: "pending" },
      data: { status: "done", text: result.text, provider: providerKey, model, durationMs: elapsed(), toolRounds: 0 },
    });
    if (stored.count) await touchConversation(prisma, job.conversationId);
  } catch (err) {
    if (deadlineHit) await fail("TURN_DEADLINE", turnRuntime.deadlineMs);
    else await fail(err instanceof ProviderError && FAILURE_CODES.has(err.code) ? err.code : "PROVIDER_ERROR", elapsed());
  } finally {
    cancel();
  }
}

/** Never rejects. A failure of its own is logged by name only (no content) and stored as PROVIDER_ERROR when it still can be. */
async function runTurn(prisma: PrismaClient, job: TurnJob): Promise<void> {
  try {
    await runTurnInner(prisma, job);
  } catch (err) {
    console.warn(JSON.stringify({ event: "assistant_turn_crashed", error: err instanceof Error ? err.name : "unknown" }));
    try {
      await failTurn(prisma, job, "PROVIDER_ERROR", { durationMs: null });
    } catch {
      /* the database itself is gone: the turn reads as lost after 90 s */
    }
  }
}

// ── send and retry ───────────────────────────────────────────────────────────

export interface ContextInput {
  screen: string;
  itemId?: string | null;
}

/** `{ screen, itemId }` as stored (no hash: that is AA4's). The item is kept only for the three screens that carry one (PD-16). */
export function contextJsonFor(context: ContextInput): string {
  const carries = ITEM_SCREENS.includes(context.screen);
  const itemId = carries && typeof context.itemId === "string" && context.itemId && context.itemId.length <= MAX_ITEM_ID_LENGTH ? context.itemId : null;
  return JSON.stringify({ screen: context.screen, itemId });
}

async function assertUnderCap(prisma: PrismaClient, userId: string, now: Date) {
  const started = await turnsStartedOn(prisma, userId, serverDayKey(now));
  if (started >= dailyTurnLimit()) throw dailyCap(liftsOn(now));
}

/** A pending turn that is still alive in the conversation. */
async function hasLivePending(prisma: PrismaClient, conversationId: string): Promise<boolean> {
  await markLostTurns(prisma, { conversationId });
  return !!(await prisma.assistantTurn.findFirst({ where: { conversationId, status: "pending" }, select: { id: true } }));
}

/** The next time in a conversation: strictly after its last turn, so order never ties. */
async function nextTime(prisma: Pick<PrismaClient, "assistantTurn">, conversationId: string, now: Date): Promise<Date> {
  const last = await prisma.assistantTurn.findFirst({ where: { conversationId }, orderBy: { createdAt: "desc" }, select: { createdAt: true } });
  return last && last.createdAt.getTime() >= now.getTime() ? new Date(last.createdAt.getTime() + 1) : now;
}

function checkTodayKey(todayKey: unknown, now: Date): string {
  if (!isGregorianTodayKey(todayKey, now)) throw badDateKey();
  return todayKey;
}

export interface SendArgs {
  conversationId?: string | null;
  text: string;
  context: ContextInput;
  todayKey: string;
}

/**
 * Stores the person's turn and a pending assistant turn (creating the
 * conversation with the first message, D-14), counts the message and the turn,
 * and starts the run. Returns the conversation's id.
 */
export async function sendMessage(prisma: PrismaClient, user: { id: string }, args: SendArgs): Promise<{ conversationId: string }> {
  const now = new Date();
  const text = typeof args.text === "string" ? args.text.trim() : "";
  if (!text) throw emptyMessage();
  if (Array.from(text).length > MAX_MESSAGE_CHARS) throw messageTooLong(MAX_MESSAGE_CHARS);
  const todayKey = checkTodayKey(args.todayKey, now);

  if (args.conversationId) {
    const existing = await prisma.assistantConversation.findUnique({ where: { id: args.conversationId }, select: { id: true, userId: true } });
    ensureOwned(existing, { user });
    if (await hasLivePending(prisma, existing.id)) throw replyPending();
  }
  await assertUnderCap(prisma, user.id, now);

  const contextJson = contextJsonFor(args.context);
  const { conversationId, job } = await prisma.$transaction(async (tx) => {
    const conversation = args.conversationId
      ? await tx.assistantConversation.update({ where: { id: args.conversationId }, data: { contextJson } })
      : await tx.assistantConversation.create({ data: { userId: user.id, contextJson } });
    const personAt = await nextTime(tx, conversation.id, now);
    const person = await tx.assistantTurn.create({
      data: { conversationId: conversation.id, userId: user.id, role: "person", status: "done", text, createdAt: personAt },
    });
    const reply = await tx.assistantTurn.create({
      data: {
        conversationId: conversation.id,
        userId: user.id,
        role: "assistant",
        status: "pending",
        replyToTurnId: person.id,
        todayKey,
        createdAt: new Date(personAt.getTime() + 1),
      },
    });
    await countTurnStarted(tx, user.id, serverDayKey(now), true);
    const job: TurnJob = { turnId: reply.id, conversationId: conversation.id, userId: user.id, replyToTurnId: person.id, createdAt: reply.createdAt };
    return { conversationId: conversation.id, job };
  });
  launch(prisma, job);
  return { conversationId };
}

export interface RetryArgs {
  turnId: string;
  context: ContextInput;
  todayKey: string;
}

const NOT_FOUND = () => new Error("Not found");

/**
 * Asks again for a failed assistant turn: a new pending turn for the same
 * person turn, the failed one kept with `retriedAt` set (PD-15). Counts a turn,
 * not a message (AC-74). Returns the conversation's id.
 */
export async function retryTurn(prisma: PrismaClient, user: { id: string }, args: RetryArgs): Promise<{ conversationId: string }> {
  const now = new Date();
  const todayKey = checkTodayKey(args.todayKey, now);
  const failed = await prisma.assistantTurn.findUnique({ where: { id: args.turnId } });
  ensureOwned(failed, { user });
  if (await hasLivePending(prisma, failed.conversationId)) throw replyPending();
  if (failed.role !== "assistant" || failed.status !== "failed" || failed.retriedAt || !failed.replyToTurnId) throw NOT_FOUND();
  await assertUnderCap(prisma, user.id, now);

  const contextJson = contextJsonFor(args.context);
  const job = await prisma.$transaction(async (tx) => {
    const marked = await tx.assistantTurn.updateMany({
      where: { id: failed.id, status: "failed", retriedAt: null },
      data: { retriedAt: now },
    });
    if (marked.count === 0) throw NOT_FOUND();
    const reply = await tx.assistantTurn.create({
      data: {
        conversationId: failed.conversationId,
        userId: user.id,
        role: "assistant",
        status: "pending",
        replyToTurnId: failed.replyToTurnId,
        todayKey,
        createdAt: await nextTime(tx, failed.conversationId, now),
      },
    });
    await tx.assistantConversation.update({ where: { id: failed.conversationId }, data: { contextJson } });
    await countTurnStarted(tx, user.id, serverDayKey(now), false);
    return { turnId: reply.id, conversationId: failed.conversationId, userId: user.id, replyToTurnId: failed.replyToTurnId!, createdAt: reply.createdAt } satisfies TurnJob;
  });
  launch(prisma, job);
  return { conversationId: failed.conversationId };
}
