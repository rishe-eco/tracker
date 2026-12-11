/**
 * The test-data fence (spec AC-21, AC-22, D-20): a test-data-only provider
 * never serves production, and never an account whose email isn't on the
 * `.test` top-level domain.
 */
import type { ProviderMeta } from "./config";
import { normalizeEmail } from "../../utils/email";

/**
 * True for `local@something.test`. Tolerant of what a person or a script might
 * hand it, and strict about what counts: trimmed, lower-cased, one trailing dot
 * (an absolute domain name) stripped, and a non-empty label before `.test`, so
 * `a@test` and `a@.test` are not test accounts.
 */
export function isTestAccount(email: string | null | undefined): boolean {
  if (typeof email !== "string") return false;
  let value = normalizeEmail(email);
  if (value.endsWith(".")) value = value.slice(0, -1);
  const at = value.lastIndexOf("@");
  if (at < 1) return false;
  const labels = value.slice(at + 1).split(".");
  if (labels.length < 2 || labels.some((label) => label === "" || /\s/.test(label))) return false;
  return labels[labels.length - 1] === "test";
}

export type FenceReason = "production" | "non_test_account";

/** Why a test-data-only provider must refuse this account, or null. Pure. */
export function fenceRefusal(
  provider: ProviderMeta,
  email: string | null | undefined,
  nodeEnv: string | undefined = process.env.NODE_ENV
): FenceReason | null {
  if (!provider.testDataOnly) return null;
  if (nodeEnv === "production") return "production";
  if (!isTestAccount(email)) return "non_test_account";
  return null;
}

/** The refusal's log line: the event, the reason and the provider, nothing else (AC-22, D-9). */
export function logFenceRefusal(provider: ProviderMeta, reason: FenceReason): void {
  console.warn(JSON.stringify({ event: "assistant_fence_refused", reason, provider: provider.key }));
}
