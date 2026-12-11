/**
 * AC-24: each adapter against a local fake HTTP server: the request shape,
 * tool-call parsing, malformed arguments, 4xx, 5xx and timeout, plus the
 * caller's abort, the log line (D-9) and the fake provider.
 */

import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDeepseekProvider, DEEPSEEK_BASE_URL } from "../services/assistant/providers/deepseek";
import { createMistralProvider, MISTRAL_BASE_URL } from "../services/assistant/providers/mistral";
import { createFakeProvider, FAKE_AFTER_TOOL_REPLY, FAKE_KEYS, FAKE_PLAIN_REPLY } from "../services/assistant/providers/fake";
import { ProviderError } from "../services/assistant/providers/errors";
import { DEEPSEEK_MODEL, MISTRAL_MODEL } from "../services/assistant/models";
import type { AdapterOptions, ChatMessage, ChatProvider, ToolDefinition } from "../services/assistant/providers/types";

interface Seen {
  method?: string;
  url?: string;
  headers: IncomingMessage["headers"];
  body: any;
}

let server: Server;
let baseUrl: string;
let seen: Seen[];
let handler: (req: IncomingMessage, res: ServerResponse, body: string) => void;

const reply = (status: number, body: unknown) => (_req: IncomingMessage, res: ServerResponse) => {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(typeof body === "string" ? body : JSON.stringify(body));
};

const completion = (message: Record<string, unknown>) => ({ choices: [{ message }] });

beforeEach(async () => {
  seen = [];
  handler = reply(200, completion({ content: "ok" }));
  server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8");
      let body: any = null;
      try {
        body = JSON.parse(raw);
      } catch {
        /* leave null */
      }
      seen.push({ method: req.method, url: req.url, headers: req.headers, body });
      handler(req, res, raw);
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(async () => {
  vi.restoreAllMocks();
  server.closeAllConnections();
  await new Promise<void>((r) => server.close(() => r()));
});

const TOOLS: ToolDefinition[] = [
  { name: "list_goals", description: "Lists the goals.", parameters: { type: "object", properties: {}, required: [] } },
];
const MESSAGES: ChatMessage[] = [
  { role: "system", content: "You are helpful." },
  { role: "user", content: "What are my goals?" },
];

const adapters: Array<[string, (o: AdapterOptions) => ChatProvider, string]> = [
  ["deepseek", createDeepseekProvider, DEEPSEEK_MODEL],
  ["mistral", createMistralProvider, MISTRAL_MODEL],
];

describe.each(adapters)("the %s adapter", (name, create, model) => {
  const make = (extra: Partial<AdapterOptions> = {}) => create({ apiKey: "test-key-123", baseUrl, ...extra });

  it("sends a chat-completions request: path, auth, model, messages, tools", async () => {
    const r = await make().complete({ messages: MESSAGES, tools: TOOLS });
    expect(r).toEqual({ text: "ok", toolCalls: [], raw: { status: 200 } });
    expect(seen).toHaveLength(1);
    expect(seen[0].method).toBe("POST");
    expect(seen[0].url).toBe("/chat/completions");
    expect(seen[0].headers.authorization).toBe("Bearer test-key-123");
    expect(seen[0].body).toEqual({
      model,
      messages: [
        { role: "system", content: "You are helpful." },
        { role: "user", content: "What are my goals?" },
      ],
      tools: [{ type: "function", function: { name: "list_goals", description: "Lists the goals.", parameters: TOOLS[0].parameters } }],
      tool_choice: "auto",
    });
  });

  it("sends no tools field when there are none", async () => {
    await make().complete({ messages: MESSAGES });
    expect(seen[0].body.tools).toBeUndefined();
    expect(seen[0].body.tool_choice).toBeUndefined();
  });

  it("parses a tool call, keeping the provider's id and sending it back unchanged", async () => {
    handler = reply(
      200,
      completion({
        content: null,
        tool_calls: [{ id: "aB3dE6gH9", type: "function", function: { name: "list_goals", arguments: '{"limit":5}' } }],
      })
    );
    const r = await make().complete({ messages: MESSAGES, tools: TOOLS });
    expect(r.text).toBe("");
    expect(r.toolCalls).toEqual([{ id: "aB3dE6gH9", name: "list_goals", arguments: { limit: 5 } }]);

    handler = reply(200, completion({ content: "You have one goal." }));
    await make().complete({
      messages: [
        ...MESSAGES,
        { role: "assistant", content: null, toolCalls: r.toolCalls },
        { role: "tool", toolCallId: r.toolCalls[0].id, content: '{"goals":[]}' },
      ],
      tools: TOOLS,
    });
    const sent = seen[1].body.messages;
    expect(sent[2]).toEqual({
      role: "assistant",
      content: null,
      tool_calls: [{ id: "aB3dE6gH9", type: "function", function: { name: "list_goals", arguments: '{"limit":5}' } }],
    });
    expect(sent[3]).toEqual({ role: "tool", tool_call_id: "aB3dE6gH9", content: '{"goals":[]}' });
  });

  it("accepts arguments sent as an object", async () => {
    handler = reply(200, completion({ content: null, tool_calls: [{ id: "x1", function: { name: "list_goals", arguments: { a: 1 } } }] }));
    expect((await make().complete({ messages: MESSAGES })).toolCalls[0].arguments).toEqual({ a: 1 });
  });

  it.each([
    ["not JSON", "{oops"],
    ["a JSON array", "[1]"],
    ["a JSON string", '"x"'],
    ["null", "null"],
    ["empty", ""],
  ])("arguments that are %s: MALFORMED_TOOL_CALL", async (_label, args) => {
    handler = reply(200, completion({ content: null, tool_calls: [{ id: "x1", function: { name: "list_goals", arguments: args } }] }));
    await expect(make().complete({ messages: MESSAGES })).rejects.toMatchObject({ code: "MALFORMED_TOOL_CALL", status: 200 });
  });

  it("a tool call with no id is malformed, never given one", async () => {
    handler = reply(200, completion({ content: null, tool_calls: [{ function: { name: "list_goals", arguments: "{}" } }] }));
    await expect(make().complete({ messages: MESSAGES })).rejects.toMatchObject({ code: "MALFORMED_TOOL_CALL" });
  });

  it("429 is PROVIDER_RATE_LIMITED", async () => {
    handler = reply(429, { error: "slow down" });
    const err = await make().complete({ messages: MESSAGES }).catch((e) => e);
    expect(err).toBeInstanceOf(ProviderError);
    expect(err).toMatchObject({ code: "PROVIDER_RATE_LIMITED", status: 429 });
  });

  it.each([400, 401, 404, 500, 503])("%i is PROVIDER_ERROR with its status", async (status) => {
    handler = reply(status, { error: "no" });
    await expect(make().complete({ messages: MESSAGES })).rejects.toMatchObject({ code: "PROVIDER_ERROR", status });
  });

  it("an unparseable body, or one with no message, is PROVIDER_ERROR", async () => {
    handler = reply(200, "<html>oops</html>");
    await expect(make().complete({ messages: MESSAGES })).rejects.toMatchObject({ code: "PROVIDER_ERROR", status: 200 });
    handler = reply(200, { choices: [] });
    await expect(make().complete({ messages: MESSAGES })).rejects.toMatchObject({ code: "PROVIDER_ERROR", status: 200 });
  });

  it("a network failure is PROVIDER_ERROR with no status", async () => {
    const dead = createServer();
    await new Promise<void>((r) => dead.listen(0, "127.0.0.1", r));
    const url = `http://127.0.0.1:${(dead.address() as AddressInfo).port}`;
    await new Promise<void>((r) => dead.close(() => r()));
    await expect(create({ apiKey: "k", baseUrl: url }).complete({ messages: MESSAGES })).rejects.toMatchObject({
      code: "PROVIDER_ERROR",
      status: null,
    });
  });

  it("its own timeout is PROVIDER_TIMEOUT", async () => {
    handler = () => {
      /* never answers */
    };
    await expect(make({ timeoutMs: 150 }).complete({ messages: MESSAGES })).rejects.toMatchObject({ code: "PROVIDER_TIMEOUT", status: null });
  });

  it("the caller's abort is rethrown untouched, and is not a provider failure", async () => {
    handler = () => {
      /* never answers */
    };
    const controller = new AbortController();
    const reason = new Error("TURN_DEADLINE");
    const pending = make({ timeoutMs: 10_000 }).complete({ messages: MESSAGES, signal: controller.signal });
    setTimeout(() => controller.abort(reason), 50);
    const err = await pending.catch((e) => e);
    expect(err).toBe(reason);
    expect(err).not.toBeInstanceOf(ProviderError);
    expect(console.warn).not.toHaveBeenCalled();
  });

  it("an already-aborted signal never reaches the server", async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(make().complete({ messages: MESSAGES, signal: controller.signal })).rejects.not.toBeInstanceOf(ProviderError);
    expect(seen).toHaveLength(0);
  });

  it("logs one line per failure: event, provider, code, status; never the body, messages or key (D-9)", async () => {
    const MARKER = "ECHOED-BODY-MARKER-5Z1";
    handler = reply(500, { error: `you said: ${MARKER}`, echo: MESSAGES });
    await make().complete({ messages: [{ role: "user", content: `private text ${MARKER}` }] }).catch(() => {});
    const warn = console.warn as unknown as ReturnType<typeof vi.fn>;
    expect(warn).toHaveBeenCalledTimes(1);
    const line = warn.mock.calls[0][0] as string;
    expect(JSON.parse(line)).toEqual({ event: "assistant_provider_failed", provider: name, code: "PROVIDER_ERROR", status: 500 });
    expect(line).not.toContain(MARKER);
    expect(line).not.toContain("test-key-123");
    expect(warn.mock.calls[0]).toHaveLength(1);
  });

  it("logs nothing on success", async () => {
    await make().complete({ messages: MESSAGES });
    expect(console.warn).not.toHaveBeenCalled();
  });
});

describe("the base URLs", () => {
  it("default to each provider's own host", () => {
    // Read from the adapters' exports rather than a request: nothing here may reach the network.
    expect(DEEPSEEK_BASE_URL).toBe("https://api.deepseek.com");
    expect(MISTRAL_BASE_URL).toBe("https://api.mistral.ai/v1");
  });
});

describe("the fake provider", () => {
  const fake = createFakeProvider();
  const ask = (text: string, tools?: ToolDefinition[]) => fake.complete({ messages: [{ role: "user", content: text }], tools });

  it("answers any unknown message, and the plain key, with the plain reply", async () => {
    expect((await ask("hello there")).text).toBe(FAKE_PLAIN_REPLY);
    expect((await ask(FAKE_KEYS.PLAIN)).text).toBe(FAKE_PLAIN_REPLY);
    expect((await ask("hello there")).toolCalls).toEqual([]);
  });

  it("keys on the last user message's exact text", async () => {
    expect((await ask(FAKE_KEYS.TOOL_CALL + " ")).toolCalls).toEqual([]);
  });

  it("the tool key returns a tool call with its own nine-alphanumeric id", async () => {
    const r = await ask(FAKE_KEYS.TOOL_CALL, TOOLS);
    expect(r.toolCalls).toHaveLength(1);
    expect(r.toolCalls[0]).toMatchObject({ name: "list_goals", arguments: {} });
    expect(r.toolCalls[0].id).toMatch(/^[A-Za-z0-9]{9}$/);
  });

  it("answers a tool result with text, never another call", async () => {
    const r = await fake.complete({
      messages: [
        { role: "user", content: FAKE_KEYS.TOOL_CALL },
        { role: "assistant", content: null, toolCalls: [{ id: "aB3dE6gH9", name: "list_goals", arguments: {} }] },
        { role: "tool", toolCallId: "aB3dE6gH9", content: "{}" },
      ],
      tools: TOOLS,
    });
    expect(r).toMatchObject({ text: FAKE_AFTER_TOOL_REPLY, toolCalls: [] });
  });

  it("the malformed key fails the way an adapter does", async () => {
    await expect(ask(FAKE_KEYS.MALFORMED, TOOLS)).rejects.toMatchObject({ code: "MALFORMED_TOOL_CALL" });
  });
});
