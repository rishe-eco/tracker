/**
 * What AA3's two integration files share: an account that is allowed, on and
 * consented with the fake provider, the operations as functions of a context,
 * and a provider whose reply the test controls.
 */
import { expect, vi } from "vitest";
import { createTestUser, prisma } from "./helpers";
import { mutationResolvers as M } from "../graphql/resolvers/mutations";
import { queryResolvers as Q } from "../graphql/resolvers/query";
import { run } from "../scripts/assistantFeature";
import { AREA_LIST_VERSION, configuredProvider } from "../services/assistant/config";
import { turnRuntime } from "../services/assistant/turns";
import { serverDayKey } from "../services/assistant/usage";
import type { ChatProvider, CompleteInput, CompleteResult } from "../services/assistant/providers/types";

export const sessionCtx = (userId: string) => ({ prisma, user: { id: userId }, auth: { kind: "session" } });

/** The fake provider on, no voice. Call in `beforeEach`, with `vi.unstubAllEnvs()` in `afterEach`. */
export function useFakeProviderEnv() {
  vi.stubEnv("ASSISTANT_PROVIDER", "fake");
  vi.stubEnv("ASSISTANT_TRANSCRIPTION_PROVIDER", "");
  vi.stubEnv("ASSISTANT_DAILY_TURN_LIMIT", "");
}

/** An account that is allowed, consented and on. Pass `consented: false` for one that is allowed only. */
export async function assistantUser(email = "a@example.com", opts: { consented?: boolean } = {}) {
  const user = await createTestUser({ email });
  vi.spyOn(console, "log").mockImplementation(() => {});
  expect(await run(["allow", "--email", email, "--key", "assistant"], prisma)).toBe(0);
  const ctx = sessionCtx(user.id);
  if (opts.consented !== false) {
    await (M.acceptAssistantConsent as any)(null, { provider: "fake", transcriptionProvider: null, areaListVersion: AREA_LIST_VERSION }, ctx);
  }
  return { user, ctx };
}

export const todayKey = () => serverDayKey();

export interface SendOverrides {
  conversationId?: string | null;
  context?: { screen: string; itemId?: string | null };
  todayKey?: string;
}

export const send = (ctx: any, text: string, o: SendOverrides = {}): Promise<any> =>
  (M.sendAssistantMessage as any)(
    null,
    { conversationId: o.conversationId ?? null, text, context: o.context ?? { screen: "today" }, todayKey: o.todayKey ?? todayKey() },
    ctx
  );

export const retry = (ctx: any, turnId: string, o: SendOverrides = {}): Promise<any> =>
  (M.retryAssistantTurn as any)(null, { turnId, context: o.context ?? { screen: "today" }, todayKey: o.todayKey ?? todayKey() }, ctx);

export const list = (ctx: any): Promise<any> => (Q.assistantConversations as any)(null, {}, ctx);
export const read = (ctx: any, id: string | null): Promise<any> => (Q.assistantConversation as any)(null, { id }, ctx);
export const del = (ctx: any, id: string): Promise<any> => (M.deleteAssistantConversation as any)(null, { id }, ctx);
export const delAll = (ctx: any): Promise<any> => (M.deleteAllAssistantConversations as any)(null, {}, ctx);

/** Replaces the turn's provider with `complete`. Returns the spy on `resolveProvider`. Needs `ASSISTANT_PROVIDER=fake` for the meta. */
export function useProvider(complete: (input: CompleteInput) => Promise<CompleteResult>) {
  const provider: ChatProvider = { complete: vi.fn(complete) };
  const spy = vi.spyOn(turnRuntime, "resolveProvider").mockImplementation(() => ({ provider, meta: configuredProvider()! }));
  return { provider, spy, complete: provider.complete as ReturnType<typeof vi.fn> };
}

export const reply = (text: string): CompleteResult => ({ text, toolCalls: [], raw: { status: 200 } });

/** A call that stays pending until `release` is called (with a reply) or `fail` is. `started` resolves once the call is made. */
export function hangingProvider() {
  let release!: (r: CompleteResult) => void;
  let fail!: (e: unknown) => void;
  let started!: () => void;
  const startedPromise = new Promise<void>((r) => (started = r));
  const used = useProvider(
    () =>
      new Promise<CompleteResult>((res, rej) => {
        release = res;
        fail = rej;
        started();
      })
  );
  return { ...used, started: startedPromise, release: (text = "late reply") => release(reply(text)), fail: (e: unknown) => fail(e) };
}

export const usageRows = (userId: string) => prisma.assistantUsageDay.findMany({ where: { userId } });
