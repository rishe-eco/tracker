/**
 * Provider failures. Not `ApolloError`: AA3 stores each as a failure turn
 * (build plan §6.2) rather than refusing a request.
 */

export type ProviderErrorCode = "PROVIDER_ERROR" | "PROVIDER_TIMEOUT" | "PROVIDER_RATE_LIMITED" | "MALFORMED_TOOL_CALL";

export class ProviderError extends Error {
  constructor(
    readonly code: ProviderErrorCode,
    /** The HTTP status, or null when there was none (a network failure, a timeout). */
    readonly status: number | null
  ) {
    super(code);
    this.name = "ProviderError";
  }
}

/**
 * The one failure log line (D-9): event, provider, code and status. Never the
 * response body, the messages or the key. Returns the error, to throw.
 */
export function providerFailure(provider: string, code: ProviderErrorCode, status: number | null): ProviderError {
  console.warn(JSON.stringify({ event: "assistant_provider_failed", provider, code, status }));
  return new ProviderError(code, status);
}
