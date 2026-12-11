/**
 * The test-data fence's email check (AC-22, D-20) and its refusal rule (AC-21).
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { fenceRefusal, isTestAccount, logFenceRefusal } from "../services/assistant/fence";
import type { ProviderMeta } from "../services/assistant/config";

const DEEPSEEK: ProviderMeta = { key: "deepseek", keyVar: "DEEPSEEK_API_KEY", testDataOnly: true };
const MISTRAL: ProviderMeta = { key: "mistral", keyVar: "MISTRAL_API_KEY", testDataOnly: false };

afterEach(() => vi.restoreAllMocks());

describe("isTestAccount", () => {
  it.each([
    "a@example.test",
    "a@sub.example.test",
    "A@EXAMPLE.TEST",
    "  a@example.test  ",
    "a@example.test.",
    "a@Example.Test.",
    "a+b@x.test",
  ])("%j is a test account", (email) => {
    expect(isTestAccount(email)).toBe(true);
  });

  it.each([
    "a@example.com",
    "a@test",
    "a@.test",
    "a@test.",
    "a@example.test.com",
    "a@example.test..",
    "a@example..test",
    "a@exam ple.test",
    "@example.test",
    "example.test",
    "a@example.testing",
    "a@mytest",
    "a@x.test@example.com",
    "a@example.com.test.evil.com",
    "",
    "   ",
  ])("%j is not", (email) => {
    expect(isTestAccount(email)).toBe(false);
  });

  it("is false for a missing email", () => {
    expect(isTestAccount(null)).toBe(false);
    expect(isTestAccount(undefined)).toBe(false);
  });
});

describe("fenceRefusal", () => {
  it("refuses a test-data-only provider in production, even for a .test account (AC-21)", () => {
    expect(fenceRefusal(DEEPSEEK, "a@x.test", "production")).toBe("production");
  });

  it("refuses a test-data-only provider for a non-test account (AC-22)", () => {
    expect(fenceRefusal(DEEPSEEK, "a@x.com", "development")).toBe("non_test_account");
    expect(fenceRefusal(DEEPSEEK, "a@x.com", undefined)).toBe("non_test_account");
  });

  it("allows it for a .test account outside production", () => {
    expect(fenceRefusal(DEEPSEEK, "a@x.test", "development")).toBeNull();
    expect(fenceRefusal(DEEPSEEK, "a@x.test", "test")).toBeNull();
  });

  it("never refuses a provider that isn't test-data-only", () => {
    expect(fenceRefusal(MISTRAL, "a@x.com", "production")).toBeNull();
  });
});

describe("the refusal's log line", () => {
  it("is the event, the reason and the provider, and nothing else (AC-22)", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    logFenceRefusal(DEEPSEEK, "non_test_account");
    expect(warn).toHaveBeenCalledTimes(1);
    expect(JSON.parse(warn.mock.calls[0][0] as string)).toEqual({
      event: "assistant_fence_refused",
      reason: "non_test_account",
      provider: "deepseek",
    });
  });
});
