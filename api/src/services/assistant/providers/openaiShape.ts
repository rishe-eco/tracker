/**
 * The chat-completions request and its parse, shared by the DeepSeek and
 * Mistral adapters. Tool-call ids are the provider's own: read on the way in,
 * written back unchanged as `tool_call_id`, never made here.
 */
import { ProviderError, providerFailure } from "./errors";
import type { AdapterOptions, ChatMessage, ChatProvider, CompleteInput, CompleteResult, ToolCall } from "./types";

export const DEFAULT_TIMEOUT_MS = 45_000;

function toWireMessage(m: ChatMessage): Record<string, unknown> {
  if (m.role === "tool") return { role: "tool", tool_call_id: m.toolCallId, content: m.content };
  if (m.role === "assistant" && m.toolCalls?.length) {
    return {
      role: "assistant",
      content: m.content,
      tool_calls: m.toolCalls.map((c) => ({
        id: c.id,
        type: "function",
        function: { name: c.name, arguments: JSON.stringify(c.arguments) },
      })),
    };
  }
  return { role: m.role, content: m.content };
}

export function buildRequestBody(model: string, input: CompleteInput): Record<string, unknown> {
  const body: Record<string, unknown> = { model, messages: input.messages.map(toWireMessage) };
  if (input.tools?.length) {
    body.tools = input.tools.map((t) => ({
      type: "function",
      function: { name: t.name, description: t.description, parameters: t.parameters },
    }));
    body.tool_choice = "auto";
  }
  return body;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** Null when `arguments` isn't a JSON object. A string is parsed; an object (Mistral sometimes sends one) is taken as is. */
function parseArguments(raw: unknown): Record<string, unknown> | null {
  if (isPlainObject(raw)) return raw;
  if (typeof raw !== "string") return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    return isPlainObject(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * A chat-completions response body to a result. `null` means the body isn't
 * the shape at all (the caller maps it to PROVIDER_ERROR); `"malformed"` means
 * a tool call with no id or name, or arguments that aren't a JSON object.
 */
export function parseChatCompletion(body: unknown): { text: string; toolCalls: ToolCall[] } | null | "malformed" {
  const message = isPlainObject(body) && Array.isArray(body.choices) && isPlainObject(body.choices[0]) ? body.choices[0].message : null;
  if (!isPlainObject(message)) return null;
  const content = message.content;
  const text = typeof content === "string" ? content : "";
  const rawCalls = message.tool_calls;
  if (rawCalls == null) return { text, toolCalls: [] };
  if (!Array.isArray(rawCalls)) return "malformed";
  const toolCalls: ToolCall[] = [];
  for (const rc of rawCalls) {
    const fn = isPlainObject(rc) && isPlainObject(rc.function) ? rc.function : null;
    if (!isPlainObject(rc) || !fn || typeof rc.id !== "string" || !rc.id || typeof fn.name !== "string" || !fn.name) return "malformed";
    const args = parseArguments(fn.arguments);
    if (!args) return "malformed";
    toolCalls.push({ id: rc.id, name: fn.name, arguments: args });
  }
  return { text, toolCalls };
}

/** An adapter for a chat-completions endpoint at `<baseUrl>/chat/completions`. */
export function createChatCompletionsProvider(
  provider: string,
  defaults: { baseUrl: string; model: string },
  opts: AdapterOptions
): ChatProvider {
  const url = `${(opts.baseUrl ?? defaults.baseUrl).replace(/\/+$/, "")}/chat/completions`;
  const model = opts.model ?? defaults.model;
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  return {
    async complete(input: CompleteInput): Promise<CompleteResult> {
      const controller = new AbortController();
      let timedOut = false;
      const timer = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, timeoutMs);
      const onCallerAbort = () => controller.abort(input.signal?.reason);
      if (input.signal?.aborted) onCallerAbort();
      else input.signal?.addEventListener("abort", onCallerAbort, { once: true });

      let status: number | null = null;
      try {
        const res = await fetch(url, {
          method: "POST",
          headers: { "content-type": "application/json", authorization: `Bearer ${opts.apiKey}` },
          body: JSON.stringify(buildRequestBody(model, input)),
          signal: controller.signal,
        });
        status = res.status;
        const text = await res.text();
        if (res.status === 429) throw providerFailure(provider, "PROVIDER_RATE_LIMITED", 429);
        if (!res.ok) throw providerFailure(provider, "PROVIDER_ERROR", res.status);
        let json: unknown;
        try {
          json = JSON.parse(text);
        } catch {
          throw providerFailure(provider, "PROVIDER_ERROR", res.status);
        }
        const parsed = parseChatCompletion(json);
        if (parsed === null) throw providerFailure(provider, "PROVIDER_ERROR", res.status);
        if (parsed === "malformed") throw providerFailure(provider, "MALFORMED_TOOL_CALL", res.status);
        return { ...parsed, raw: { status: res.status } };
      } catch (err) {
        if (err instanceof ProviderError) throw err;
        // The caller's own abort passes through untouched (AA3 names it TURN_DEADLINE).
        if (input.signal?.aborted) throw err;
        if (timedOut) throw providerFailure(provider, "PROVIDER_TIMEOUT", status);
        throw providerFailure(provider, "PROVIDER_ERROR", status);
      } finally {
        clearTimeout(timer);
        input.signal?.removeEventListener("abort", onCallerAbort);
      }
    },
  };
}
