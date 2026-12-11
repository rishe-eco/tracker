/** The provider interface: the chat-completions shape with tool calls (spec AC-18). */

export interface ToolDefinition {
  name: string;
  description: string;
  /** A JSON Schema object. */
  parameters: Record<string, unknown>;
}

/** `id` is the provider's own, kept and sent back unchanged. Shared code never makes one. */
export interface ToolCall {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
}

export type ChatMessage =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content: string | null; toolCalls?: ToolCall[] }
  | { role: "tool"; toolCallId: string; content: string };

export interface CompleteInput {
  messages: ChatMessage[];
  tools?: ToolDefinition[];
  /** The caller's abort (AA3's turn deadline). An abort from it is rethrown untouched. */
  signal?: AbortSignal;
}

export interface CompleteResult {
  text: string;
  toolCalls: ToolCall[];
  raw: { status: number };
}

export interface ChatProvider {
  complete(input: CompleteInput): Promise<CompleteResult>;
}

export interface AdapterOptions {
  apiKey: string;
  model?: string;
  /** Overrides the provider's base URL; tests point it at `http://127.0.0.1:<port>`. */
  baseUrl?: string;
  /** This adapter's own timeout. Default 45 000. */
  timeoutMs?: number;
}
