/** DeepSeek: test data only. The fence is `index.ts`'s; this adapter never re-checks it. */
import { DEEPSEEK_MODEL } from "../models";
import { createChatCompletionsProvider } from "./openaiShape";
import type { AdapterOptions, ChatProvider } from "./types";

export const DEEPSEEK_BASE_URL = "https://api.deepseek.com";

export function createDeepseekProvider(opts: AdapterOptions): ChatProvider {
  return createChatCompletionsProvider("deepseek", { baseUrl: DEEPSEEK_BASE_URL, model: DEEPSEEK_MODEL }, opts);
}
