/** Mistral. Requires tool-call ids of nine alphanumerics; it makes its own and we send them back unchanged. */
import { MISTRAL_MODEL } from "../models";
import { createChatCompletionsProvider } from "./openaiShape";
import type { AdapterOptions, ChatProvider } from "./types";

export const MISTRAL_BASE_URL = "https://api.mistral.ai/v1";

export function createMistralProvider(opts: AdapterOptions): ChatProvider {
  return createChatCompletionsProvider("mistral", { baseUrl: MISTRAL_BASE_URL, model: MISTRAL_MODEL }, opts);
}
