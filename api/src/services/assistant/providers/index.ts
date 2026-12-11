/**
 * The one place a call's provider is chosen, and the one place the test-data
 * fence is consulted for a call (AA0's `fenceRefusal`). Adapters never
 * re-check it. AA3's turn calls this.
 */
import { configuredProvider, type ProviderMeta } from "../config";
import { fenceRefusal, logFenceRefusal } from "../fence";
import { createDeepseekProvider } from "./deepseek";
import { createFakeProvider } from "./fake";
import { createMistralProvider } from "./mistral";
import type { ChatProvider } from "./types";

export type ChatProviderResolution =
  | { provider: ChatProvider; meta: ProviderMeta }
  | { unavailable: "NO_PROVIDER" | "TEST_DATA_FENCE" };

/**
 * The configured provider for this account, or why there is none. Nothing
 * throws: a missing provider or key, or the fake in production, is
 * `NO_PROVIDER`; a test-data-only provider in production or for a non-`.test`
 * account is `TEST_DATA_FENCE`, logged without content.
 */
export function resolveChatProvider(
  email: string | null | undefined,
  nodeEnv: string | undefined = process.env.NODE_ENV,
  /** Each call's own timeout (the turn passes 30 000, PD-1). Left out, the adapter's default applies. */
  timeoutMs?: number
): ChatProviderResolution {
  const meta = configuredProvider(nodeEnv);
  if (!meta) return { unavailable: "NO_PROVIDER" };
  const reason = fenceRefusal(meta, email, nodeEnv);
  if (reason) {
    logFenceRefusal(meta, reason);
    return { unavailable: "TEST_DATA_FENCE" };
  }
  const apiKey = meta.keyVar ? (process.env[meta.keyVar]?.trim() ?? "") : "";
  switch (meta.key) {
    case "deepseek":
      return { provider: createDeepseekProvider({ apiKey, timeoutMs }), meta };
    case "mistral":
      return { provider: createMistralProvider({ apiKey, timeoutMs }), meta };
    case "fake":
      return { provider: createFakeProvider(), meta };
    default:
      return { unavailable: "NO_PROVIDER" };
  }
}
