/**
 * The fake provider (build plan PD-7): scripted replies keyed by the last user
 * message's exact text, for e2e and local work. Nothing leaves the process.
 * It is the provider, so it makes its own tool-call ids (nine alphanumerics,
 * as Mistral requires); the shared code never does.
 */
import { randomBytes } from "node:crypto";
import { parseChatCompletion } from "./openaiShape";
import { providerFailure } from "./errors";
import type { ChatProvider, CompleteInput, CompleteResult } from "./types";

/** The messages that script a reply. Any other message gets the plain reply. */
export const FAKE_KEYS = {
  /** A plain reply (also what any unknown message gets). */
  PLAIN: "fake:plain",
  /** A tool call: the first tool offered, or `fake_tool`, with no arguments. */
  TOOL_CALL: "fake:tool",
  /** A tool call whose arguments aren't a JSON object: MALFORMED_TOOL_CALL. */
  MALFORMED: "fake:malformed",
} as const;

export const FAKE_PLAIN_REPLY = "This is the fake provider's reply.";
export const FAKE_AFTER_TOOL_REPLY = "This is the fake provider's reply after a tool result.";

const ALPHANUMERIC = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";

function fakeToolCallId(): string {
  return Array.from(randomBytes(9), (b) => ALPHANUMERIC[b % ALPHANUMERIC.length]).join("");
}

function wireBody(message: Record<string, unknown>): unknown {
  return { choices: [{ message }] };
}

function toolCallBody(name: string, args: string): unknown {
  return wireBody({ content: null, tool_calls: [{ id: fakeToolCallId(), type: "function", function: { name, arguments: args } }] });
}

export function createFakeProvider(): ChatProvider {
  return {
    async complete(input: CompleteInput): Promise<CompleteResult> {
      const last = input.messages[input.messages.length - 1];
      const lastUser = [...input.messages].reverse().find((m) => m.role === "user");
      const key = lastUser?.content;
      let body: unknown;
      if (last?.role === "tool") {
        // A tool result closes the round: never another call, so a turn can't loop on the fake.
        body = wireBody({ content: FAKE_AFTER_TOOL_REPLY });
      } else if (key === FAKE_KEYS.TOOL_CALL) {
        body = toolCallBody(input.tools?.[0]?.name ?? "fake_tool", "{}");
      } else if (key === FAKE_KEYS.MALFORMED) {
        body = toolCallBody(input.tools?.[0]?.name ?? "fake_tool", "{not json");
      } else {
        body = wireBody({ content: FAKE_PLAIN_REPLY });
      }
      // Through the shared parser, so the fake's malformed key exercises the real rule.
      const parsed = parseChatCompletion(body);
      if (parsed === null || parsed === "malformed") throw providerFailure("fake", "MALFORMED_TOOL_CALL", 200);
      return { ...parsed, raw: { status: 200 } };
    },
  };
}
