/**
 * Each guard class against the callers it must refuse (AC-5, AC-7, AC-9; the
 * code and reason reaching a client, AC-21 and AC-22).
 *
 * AA0 has no `on`-class operation (they arrive in AA3, AA5 and AA12b), so that
 * class is tested through its wrapper around a stub resolver. A read-scoped API
 * token on a mutation is refused earlier, by `enforceTokenScope` in index.ts
 * ("This API token is read-only…"); it never reaches the guard there. Called
 * straight at the resolver, as here, the guard answers it too.
 */

import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import type { AddressInfo } from "net";
import type { Server } from "http";
import { ApolloServer } from "apollo-server-express";
import { clearDb, createTestUser, prisma } from "../test/helpers";
import { typeDefs, resolvers } from "../graphql";
import { errorPolicy } from "../graphql/errorPolicy";
import { mutationResolvers as M } from "../graphql/resolvers/mutations";
import { queryResolvers as Q } from "../graphql/resolvers/query";
import { ASSISTANT_GUARDS, guard, type GuardClass } from "../services/assistant/guards";
import { AREA_LIST_VERSION } from "../services/assistant/config";
import { run } from "../scripts/assistantFeature";

beforeEach(async () => {
  vi.stubEnv("ASSISTANT_PROVIDER", "mistral");
  vi.stubEnv("MISTRAL_API_KEY", "test-key");
  vi.stubEnv("ASSISTANT_TRANSCRIPTION_PROVIDER", "");
  await clearDb();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

afterAll(async () => {
  await prisma.$disconnect();
});

const sessionCtx = (userId: string) => ({ prisma, user: { id: userId }, auth: { kind: "session" } });
const tokenCtx = (userId: string, scope: "read" | "write") => ({
  prisma,
  user: { id: userId },
  auth: { kind: "apiToken", tokenId: "t", scope },
});

const SESSION_ONLY = { extensions: { code: "ASSISTANT_SESSION_ONLY" } };
const off = (reason: string) => ({ extensions: { code: "ASSISTANT_OFF", reason } });

async function allow(userId: string, email: string) {
  vi.spyOn(console, "log").mockImplementation(() => {});
  await run(["allow", "--email", email, "--key", "assistant"], prisma);
  return userId;
}
async function consent(ctx: any) {
  await (M.acceptAssistantConsent as any)(
    null,
    { provider: "mistral", transcriptionProvider: null, areaListVersion: AREA_LIST_VERSION },
    ctx
  );
}

/** The three AA0 operations a person can call, plus the state query, each as a function of a context. */
const OPS: Record<string, (ctx: any) => Promise<unknown>> = {
  assistantState: (ctx) => (Q.assistantState as any)(null, {}, ctx),
  setAssistantOn: (ctx) => (M.setAssistantOn as any)(null, { on: false }, ctx),
  acceptAssistantConsent: (ctx) =>
    (M.acceptAssistantConsent as any)(null, { provider: "mistral", transcriptionProvider: null, areaListVersion: AREA_LIST_VERSION }, ctx),
  withdrawAssistantConsent: (ctx) => (M.withdrawAssistantConsent as any)(null, {}, ctx),
};

describe("an API token is refused on every operation, of any scope (AC-7)", () => {
  it.each(Object.keys(OPS))("%s: a write token gets ASSISTANT_SESSION_ONLY, never Unauthorized", async (name) => {
    const user = await createTestUser();
    await allow(user.id, user.email);
    const err: any = await OPS[name](tokenCtx(user.id, "write")).catch((e: any) => e);
    expect(err).toMatchObject(SESSION_ONLY);
    expect(err.message).not.toBe("Unauthorized");
  });

  it.each(Object.keys(OPS))("%s: a read token gets ASSISTANT_SESSION_ONLY (a mutation is refused earlier in the server, and still not Unauthorized)", async (name) => {
    const user = await createTestUser();
    await allow(user.id, user.email);
    const err: any = await OPS[name](tokenCtx(user.id, "read")).catch((e: any) => e);
    expect(err).toMatchObject(SESSION_ONLY);
    expect(err.message).not.toBe("Unauthorized");
  });

  it("no user is still Unauthorized, on every operation", async () => {
    for (const name of Object.keys(OPS)) {
      await expect(OPS[name]({ prisma, user: null, auth: null }), name).rejects.toThrow("Unauthorized");
    }
  });

  it("a session whose user was deleted is Unauthorized (convention 11)", async () => {
    await expect(OPS.assistantState({ prisma, user: { id: "gone" }, auth: { kind: "session" } })).rejects.toThrow("Unauthorized");
  });
});

describe("the state class answers an account that isn't allowed", () => {
  it("assistantState works for a session whatever the switch says", async () => {
    const user = await createTestUser();
    expect(await OPS.assistantState(sessionCtx(user.id))).toMatchObject({ allowed: false, on: false, consented: false });
  });
});

describe("the allowed class needs allowance, and nothing else", () => {
  it.each(["setAssistantOn", "acceptAssistantConsent", "withdrawAssistantConsent"])(
    "%s: not allowed is ASSISTANT_OFF NOT_ALLOWED",
    async (name) => {
      const user = await createTestUser();
      await expect(OPS[name](sessionCtx(user.id))).rejects.toMatchObject(off("NOT_ALLOWED"));
    }
  );

  it.each(["setAssistantOn", "withdrawAssistantConsent"])("%s works while the assistant is off, consent is stale, and no provider is configured", async (name) => {
    const user = await createTestUser();
    await allow(user.id, user.email);
    const ctx = sessionCtx(user.id);
    await consent(ctx);
    vi.stubEnv("ASSISTANT_TRANSCRIPTION_PROVIDER", "voxtral"); // consent is now stale
    vi.stubEnv("ASSISTANT_PROVIDER", ""); // and no provider
    await expect(OPS[name](ctx)).resolves.toMatchObject({ on: false });
  });
});

describe("the on class (wrapped around a stub, since AA0 has no operation of it)", () => {
  const stub = vi.fn(async () => "ran");
  const wrapped = guard("on")(stub);

  beforeEach(() => stub.mockClear());

  const call = (ctx: any) => wrapped(null, {}, ctx);

  it("runs the resolver when allowed, on, consented and a provider serves the account", async () => {
    const user = await createTestUser();
    await allow(user.id, user.email);
    await consent(sessionCtx(user.id));
    await expect(call(sessionCtx(user.id))).resolves.toBe("ran");
  });

  it("refuses an account that isn't allowed: NOT_ALLOWED", async () => {
    const user = await createTestUser();
    await expect(call(sessionCtx(user.id))).rejects.toMatchObject(off("NOT_ALLOWED"));
    expect(stub).not.toHaveBeenCalled();
  });

  it("refuses an allowed account that has it off: NOT_ON", async () => {
    const user = await createTestUser();
    await allow(user.id, user.email);
    await expect(call(sessionCtx(user.id))).rejects.toMatchObject(off("NOT_ON"));
  });

  it("refuses once the person turns it off: NOT_ON", async () => {
    const user = await createTestUser();
    await allow(user.id, user.email);
    const ctx = sessionCtx(user.id);
    await consent(ctx);
    await (M.setAssistantOn as any)(null, { on: false }, ctx);
    await expect(call(ctx)).rejects.toMatchObject(off("NOT_ON"));
  });

  it("refuses when consent is out of date: CONSENT", async () => {
    const user = await createTestUser();
    await allow(user.id, user.email);
    const ctx = sessionCtx(user.id);
    await consent(ctx);
    vi.stubEnv("ASSISTANT_TRANSCRIPTION_PROVIDER", "voxtral");
    await expect(call(ctx)).rejects.toMatchObject(off("CONSENT"));
    expect(stub).not.toHaveBeenCalled();
  });

  it("refuses after consent is withdrawn: NOT_ON", async () => {
    const user = await createTestUser();
    await allow(user.id, user.email);
    const ctx = sessionCtx(user.id);
    await consent(ctx);
    await (M.withdrawAssistantConsent as any)(null, {}, ctx);
    await expect(call(ctx)).rejects.toMatchObject(off("NOT_ON"));
  });

  it("refuses revoked allowance at once: NOT_ALLOWED (AC-6)", async () => {
    const user = await createTestUser();
    await allow(user.id, user.email);
    const ctx = sessionCtx(user.id);
    await consent(ctx);
    await run(["revoke", "--email", user.email, "--key", "assistant"], prisma);
    await expect(call(ctx)).rejects.toMatchObject(off("NOT_ALLOWED"));
  });

  it("refuses with no provider: NO_PROVIDER", async () => {
    const user = await createTestUser();
    await allow(user.id, user.email);
    const ctx = sessionCtx(user.id);
    await consent(ctx);
    vi.stubEnv("ASSISTANT_PROVIDER", "");
    await expect(call(ctx)).rejects.toMatchObject(off("NO_PROVIDER"));
  });

  it("refuses a test-data-only provider for a non-.test account, logging the reason and provider only: TEST_DATA_FENCE", async () => {
    vi.stubEnv("ASSISTANT_PROVIDER", "deepseek");
    vi.stubEnv("DEEPSEEK_API_KEY", "k");
    const user = await createTestUser({ email: "real.person@example.com" });
    await allow(user.id, user.email);
    // Consent is written directly: accepting through the API is refused for this account.
    await prisma.assistantConsent.create({ data: { userId: user.id, provider: "deepseek", areaListVersion: AREA_LIST_VERSION } });
    await prisma.userFeature.update({ where: { userId_key: { userId: user.id, key: "assistant" } }, data: { onAt: new Date() } });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await expect(call(sessionCtx(user.id))).rejects.toMatchObject(off("TEST_DATA_FENCE"));
    expect(stub).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledTimes(1);
    const line = warn.mock.calls[0][0] as string;
    expect(JSON.parse(line)).toEqual({ event: "assistant_fence_refused", reason: "non_test_account", provider: "deepseek" });
    expect(line).not.toContain("real.person");
  });

  it("refuses a test-data-only provider in production, even for a .test account", async () => {
    vi.stubEnv("ASSISTANT_PROVIDER", "deepseek");
    vi.stubEnv("DEEPSEEK_API_KEY", "k");
    const user = await createTestUser({ email: "t@example.test" });
    await allow(user.id, user.email);
    const ctx = sessionCtx(user.id);
    await (M.acceptAssistantConsent as any)(null, { provider: "deepseek", transcriptionProvider: null, areaListVersion: AREA_LIST_VERSION }, ctx);
    await expect(call(ctx)).resolves.toBe("ran");
    vi.stubEnv("NODE_ENV", "production");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const err = await call(ctx).catch((e: Error) => e);
    expect(err).toMatchObject(off("TEST_DATA_FENCE"));
    // verify AA0: the account is a test account; the refusal is the server's, and the message mustn't say otherwise.
    expect((err as Error).message).not.toMatch(/isn't one|not a test account/i);
    expect(JSON.parse(String(warn.mock.calls[0][0]))).toEqual({ event: "assistant_fence_refused", reason: "production", provider: "deepseek" });
  });

  it("an API token is refused first, and no user is Unauthorized", async () => {
    const user = await createTestUser();
    await allow(user.id, user.email);
    await expect(call(tokenCtx(user.id, "write"))).rejects.toMatchObject(SESSION_ONLY);
    await expect(call(tokenCtx(user.id, "read"))).rejects.toMatchObject(SESSION_ONLY);
    await expect(call({ prisma, user: null, auth: null })).rejects.toThrow("Unauthorized");
  });
});

describe("the state and owner classes (wrapped around stubs)", () => {
  it.each(["state", "owner"] as GuardClass[])("%s: runs for a session whatever the switch says, refuses a token", async (cls) => {
    const user = await createTestUser();
    const wrapped = guard(cls)(async () => "ran");
    await expect(wrapped(null, {}, sessionCtx(user.id))).resolves.toBe("ran");
    await expect(wrapped(null, {}, tokenCtx(user.id, "read"))).rejects.toMatchObject(SESSION_ONLY);
    await expect(wrapped(null, {}, tokenCtx(user.id, "write"))).rejects.toMatchObject(SESSION_ONLY);
  });

  it("the table has a wrapper for every class it names", () => {
    for (const cls of new Set(Object.values(ASSISTANT_GUARDS))) expect(typeof guard(cls)).toBe("function");
  });
});

describe("what a client receives, over HTTP in production (code and reason survive the formatter)", () => {
  let running: { apollo: ApolloServer; http: Server } | null = null;
  afterEach(async () => {
    if (!running) return;
    await running.apollo.stop();
    await new Promise((resolve) => running!.http.close(resolve));
    running = null;
  });

  async function post(context: object, query: string) {
    const apollo = new ApolloServer({ typeDefs, resolvers, ...errorPolicy("production"), context: () => context });
    await apollo.start();
    const app = express();
    apollo.applyMiddleware({ app: app as any });
    const http = await new Promise<Server>((resolve) => {
      const s = app.listen(0, () => resolve(s));
    });
    running = { apollo, http };
    const { port } = http.address() as AddressInfo;
    const res = await fetch(`http://127.0.0.1:${port}/graphql`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query }),
    });
    const text = await res.text();
    return { text, body: JSON.parse(text) };
  }

  it("ASSISTANT_OFF carries its reason, and no exception", async () => {
    const user = await createTestUser();
    const { text, body } = await post(sessionCtx(user.id), "mutation { setAssistantOn(on: true) { on } }");
    const [error] = body.errors;
    expect(error.extensions.code).toBe("ASSISTANT_OFF");
    expect(error.extensions.reason).toBe("NOT_ALLOWED");
    expect(error.extensions).not.toHaveProperty("exception");
    expect(text).not.toMatch(/stacktrace/i);
  });

  it("ASSISTANT_SESSION_ONLY and ASSISTANT_CONSENT_CHANGED keep their code", async () => {
    const user = await createTestUser();
    await allow(user.id, user.email);
    let r = await post(tokenCtx(user.id, "write"), "{ assistantState { on } }");
    expect(r.body.errors[0].extensions.code).toBe("ASSISTANT_SESSION_ONLY");
    expect(r.body.errors[0].message).not.toBe("Unauthorized");
    await running!.apollo.stop();
    await new Promise((resolve) => running!.http.close(resolve));
    running = null;
    r = await post(sessionCtx(user.id), 'mutation { acceptAssistantConsent(provider: "deepseek", areaListVersion: "1") { on } }');
    expect(r.body.errors[0].extensions.code).toBe("ASSISTANT_CONSENT_CHANGED");
    expect(r.body.errors[0].extensions.changes).toEqual(["provider"]);
  });
});
