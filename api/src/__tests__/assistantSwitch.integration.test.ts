/**
 * The assistant's switch and consent (AA0): AC-1, AC-2, AC-9, AC-21, AC-22, and
 * the cascades that hold AC-58's "deleted with the account" (D-12).
 *
 * Resolvers are called directly with a session context; the provider is
 * configured through the environment each test sets, because `config.ts` reads
 * it on every call.
 */

import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearDb, createTestUser, prisma } from "../test/helpers";
import { mutationResolvers as M } from "../graphql/resolvers/mutations";
import { queryResolvers as Q } from "../graphql/resolvers/query";
import { run } from "../scripts/assistantFeature";
import { AREA_LIST_VERSION } from "../services/assistant/config";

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

const ctxFor = (userId: string) => ({ prisma, user: { id: userId }, auth: { kind: "session" } });
const state = (ctx: any) => (Q.assistantState as any)(null, {}, ctx);
const setOn = (ctx: any, on: boolean) => (M.setAssistantOn as any)(null, { on }, ctx);
const accept = (ctx: any, shown: object = {}) =>
  (M.acceptAssistantConsent as any)(
    null,
    { provider: "mistral", transcriptionProvider: null, areaListVersion: AREA_LIST_VERSION, ...shown },
    ctx
  );
const withdraw = (ctx: any) => (M.withdrawAssistantConsent as any)(null, {}, ctx);

async function allow(email: string, key = "assistant") {
  vi.spyOn(console, "log").mockImplementation(() => {});
  return run(["allow", "--email", email, "--key", key], prisma);
}

async function allowedUser(email = "a@example.com") {
  const user = await createTestUser({ email });
  expect(await allow(email)).toBe(0);
  return { user, ctx: ctxFor(user.id) };
}

describe("the feature mechanism and the script (AC-1, AC-2)", () => {
  it("allow stores allowance per account and key; revoke clears it and the switch", async () => {
    const { user, ctx } = await allowedUser();
    const other = await createTestUser({ email: "other@example.com" });

    expect((await state(ctx)).allowed).toBe(true);
    expect((await state(ctxFor(other.id))).allowed).toBe(false);

    await accept(ctx);
    expect((await state(ctx)).on).toBe(true);

    vi.spyOn(console, "log").mockImplementation(() => {});
    expect(await run(["revoke", "--email", "a@example.com", "--key", "assistant"], prisma)).toBe(0);
    const row = await prisma.userFeature.findUnique({ where: { userId_key: { userId: user.id, key: "assistant" } } });
    expect(row?.allowedAt).toBeNull();
    expect(row?.onAt).toBeNull();
    expect((await state(ctx)).allowed).toBe(false);
    expect((await state(ctx)).on).toBe(false);
  });

  it("allowing twice keeps one row per account and key", async () => {
    const { user } = await allowedUser();
    await allow("a@example.com");
    expect(await prisma.userFeature.count({ where: { userId: user.id } })).toBe(1);
  });

  it("exits 1 for an unknown email, an unknown key, or a malformed call, and writes nothing", async () => {
    await createTestUser({ email: "a@example.com" });
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await run(["allow", "--email", "nobody@none.test", "--key", "assistant"], prisma)).toBe(1);
    expect(await run(["allow", "--email", "a@example.com", "--key", "telepathy"], prisma)).toBe(1);
    expect(await run(["allow", "--email", "a@example.com"], prisma)).toBe(1);
    expect(await run(["bless", "--email", "a@example.com", "--key", "assistant"], prisma)).toBe(1);
    expect(await prisma.userFeature.count()).toBe(0);
  });

  it("the toggle on a feature that isn't allowed is refused, and writes nothing", async () => {
    const user = await createTestUser();
    await expect(setOn(ctxFor(user.id), true)).rejects.toMatchObject({
      extensions: { code: "ASSISTANT_OFF", reason: "NOT_ALLOWED" },
    });
    await expect(accept(ctxFor(user.id))).rejects.toMatchObject({
      extensions: { code: "ASSISTANT_OFF", reason: "NOT_ALLOWED" },
    });
    expect(await prisma.userFeature.count()).toBe(0);
    expect(await prisma.assistantConsent.count()).toBe(0);
  });
});

describe("consent and the toggle (AC-8, AC-9, AC-10)", () => {
  it("turning on without consent is refused ASSISTANT_CONSENT_NEEDED; off is always allowed", async () => {
    const { ctx } = await allowedUser();
    await expect(setOn(ctx, true)).rejects.toMatchObject({ extensions: { code: "ASSISTANT_CONSENT_NEEDED" } });
    expect((await setOn(ctx, false)).on).toBe(false);
  });

  it("accepting stores the date, provider, transcription provider and area list version, and turns it on", async () => {
    vi.stubEnv("ASSISTANT_TRANSCRIPTION_PROVIDER", "voxtral");
    const { user, ctx } = await allowedUser();
    const s = await accept(ctx, { transcriptionProvider: "voxtral" });
    expect(s).toMatchObject({ allowed: true, on: true, consented: true, consentOutOfDate: false, consentChanges: [], available: true });
    const consent = await prisma.assistantConsent.findUnique({ where: { userId: user.id } });
    expect(consent).toMatchObject({ provider: "mistral", transcriptionProvider: "voxtral", areaListVersion: AREA_LIST_VERSION });
    expect(consent?.acceptedAt).toBeInstanceOf(Date);
  });

  it("the toggle works after consent, and withdrawing deletes consent and turns it off", async () => {
    const { ctx } = await allowedUser();
    await accept(ctx);
    expect((await setOn(ctx, false)).on).toBe(false);
    expect((await setOn(ctx, true)).on).toBe(true);
    const s = await withdraw(ctx);
    expect(s).toMatchObject({ on: false, consented: false, allowed: true });
    expect(await prisma.assistantConsent.count()).toBe(0);
    await expect(setOn(ctx, true)).rejects.toMatchObject({ extensions: { code: "ASSISTANT_CONSENT_NEEDED" } });
  });

  it("withdrawing leaves conversations", async () => {
    const { user, ctx } = await allowedUser();
    await accept(ctx);
    await prisma.assistantConversation.create({ data: { userId: user.id } });
    expect((await withdraw(ctx)).hasConversations).toBe(true);
  });

  it.each([
    ["provider", { provider: "deepseek" }],
    ["transcriptionProvider", { transcriptionProvider: "voxtral" }],
    ["areaListVersion", { areaListVersion: "0" }],
  ])("accepting with a different %s than the server's refuses ASSISTANT_CONSENT_CHANGED and stores nothing (PD-24)", async (name, shown) => {
    const { ctx } = await allowedUser();
    await expect(accept(ctx, shown)).rejects.toMatchObject({
      extensions: { code: "ASSISTANT_CONSENT_CHANGED", changes: [name] },
    });
    expect(await prisma.assistantConsent.count()).toBe(0);
    expect((await state(ctx)).on).toBe(false);
  });

  it("a consent given and then changed on the server is out of date and names what changed (AC-9)", async () => {
    const { ctx } = await allowedUser();
    await accept(ctx);

    vi.stubEnv("ASSISTANT_TRANSCRIPTION_PROVIDER", "voxtral");
    let s = await state(ctx);
    expect(s).toMatchObject({ on: true, consented: true, consentOutOfDate: true, consentChanges: ["transcriptionProvider"] });

    vi.stubEnv("ASSISTANT_PROVIDER", "deepseek");
    vi.stubEnv("DEEPSEEK_API_KEY", "k");
    s = await state(ctx);
    expect(s.consentChanges).toEqual(["provider", "transcriptionProvider"]);
  });

  it("turning on with out-of-date consent is refused until it is accepted again", async () => {
    const { ctx } = await allowedUser();
    await accept(ctx);
    await setOn(ctx, false);
    vi.stubEnv("ASSISTANT_TRANSCRIPTION_PROVIDER", "voxtral");
    await expect(setOn(ctx, true)).rejects.toMatchObject({ extensions: { code: "ASSISTANT_CONSENT_NEEDED" } });
    const s = await accept(ctx, { transcriptionProvider: "voxtral" });
    expect(s).toMatchObject({ on: true, consentOutOfDate: false });
  });
});

describe("availability and the test-data fence (AC-19, AC-21, AC-22)", () => {
  it.each([
    ["unset", { ASSISTANT_PROVIDER: "" }],
    ["unknown", { ASSISTANT_PROVIDER: "gpt" }],
    ["key empty", { ASSISTANT_PROVIDER: "mistral", MISTRAL_API_KEY: "  " }],
  ])("provider %s: unavailable NO_PROVIDER, nothing throws, the toggle and consent refuse", async (_label, env) => {
    const { ctx } = await allowedUser();
    for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
    const s = await state(ctx);
    expect(s).toMatchObject({ available: false, unavailableReason: "NO_PROVIDER", provider: null });
    await expect(setOn(ctx, true)).rejects.toMatchObject({ extensions: { code: "ASSISTANT_OFF", reason: "NO_PROVIDER" } });
    await expect(accept(ctx)).rejects.toMatchObject({ extensions: { code: "ASSISTANT_OFF", reason: "NO_PROVIDER" } });
    expect(await prisma.assistantConsent.count()).toBe(0);
  });

  it("a test-data-only provider is unavailable for a non-.test account, and available for a .test one", async () => {
    vi.stubEnv("ASSISTANT_PROVIDER", "deepseek");
    vi.stubEnv("DEEPSEEK_API_KEY", "k");
    const real = await allowedUser("real@example.com");
    const test = await allowedUser("t@example.test");
    expect(await state(real.ctx)).toMatchObject({ available: false, unavailableReason: "TEST_DATA_FENCE" });
    await expect(setOn(real.ctx, true)).rejects.toMatchObject({ extensions: { reason: "TEST_DATA_FENCE" } });
    await expect(accept(real.ctx, { provider: "deepseek" })).rejects.toMatchObject({ extensions: { reason: "TEST_DATA_FENCE" } });
    expect(await state(test.ctx)).toMatchObject({ available: true, unavailableReason: null, provider: { key: "deepseek" } });
    expect((await accept(test.ctx, { provider: "deepseek" })).on).toBe(true);
  });

  it("in production a test-data-only provider is unavailable even for a .test account", async () => {
    vi.stubEnv("ASSISTANT_PROVIDER", "deepseek");
    vi.stubEnv("DEEPSEEK_API_KEY", "k");
    const test = await allowedUser("t@example.test");
    vi.stubEnv("NODE_ENV", "production");
    expect(await state(test.ctx)).toMatchObject({ available: false, unavailableReason: "TEST_DATA_FENCE" });
  });

  it("the state names the area list and its version", async () => {
    const { ctx } = await allowedUser();
    const s = await state(ctx);
    expect(s.areaListVersion).toBe(AREA_LIST_VERSION);
    expect(s.areas).toContain("goals");
    expect(s.areas).not.toContain("reflect");
  });
});

describe("the six tables cascade from the account (D-12)", () => {
  it("deleting the User deletes a row in each", async () => {
    const user = await createTestUser();
    const conv = await prisma.assistantConversation.create({ data: { userId: user.id } });
    const turn = await prisma.assistantTurn.create({
      data: { conversationId: conv.id, userId: user.id, role: "person", status: "done", text: "hi" },
    });
    await prisma.assistantProposal.create({
      data: {
        conversationId: conv.id, turnId: turn.id, userId: user.id, kind: "set_wording", status: "undecided",
        payloadJson: "{}", snapshotJson: "{}", wordingJson: "{}",
      },
    });
    await prisma.userFeature.create({ data: { userId: user.id, key: "assistant", allowedAt: new Date() } });
    await prisma.assistantConsent.create({ data: { userId: user.id, provider: "mistral", areaListVersion: "1" } });
    await prisma.assistantUsageDay.create({ data: { userId: user.id, dayKey: "2031-03-01" } });

    await prisma.user.delete({ where: { id: user.id } });

    expect(await prisma.userFeature.count()).toBe(0);
    expect(await prisma.assistantConsent.count()).toBe(0);
    expect(await prisma.assistantConversation.count()).toBe(0);
    expect(await prisma.assistantTurn.count()).toBe(0);
    expect(await prisma.assistantProposal.count()).toBe(0);
    expect(await prisma.assistantUsageDay.count()).toBe(0);
  });
});
