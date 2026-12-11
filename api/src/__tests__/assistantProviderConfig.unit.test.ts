/**
 * AC-19, and the production refusals (AC-21): a missing provider or key reports
 * unavailable and throws nothing; DeepSeek and the fake are refused under
 * `production`, each as its own reason.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { configuredProvider } from "../services/assistant/config";
import { resolveChatProvider } from "../services/assistant/providers";
import { DEEPSEEK_MODEL, MISTRAL_MODEL } from "../services/assistant/models";

beforeEach(() => {
  vi.stubEnv("ASSISTANT_PROVIDER", "");
  vi.stubEnv("MISTRAL_API_KEY", "");
  vi.stubEnv("DEEPSEEK_API_KEY", "");
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("a missing provider or key is unavailable and throws nothing (AC-19)", () => {
  it("no provider", () => {
    expect(configuredProvider("development")).toBeNull();
    expect(resolveChatProvider("a@x.test", "development")).toEqual({ unavailable: "NO_PROVIDER" });
  });

  it("an unknown provider", () => {
    vi.stubEnv("ASSISTANT_PROVIDER", "gpt");
    expect(resolveChatProvider("a@x.test", "development")).toEqual({ unavailable: "NO_PROVIDER" });
  });

  it.each([
    ["mistral", "MISTRAL_API_KEY"],
    ["deepseek", "DEEPSEEK_API_KEY"],
  ])("%s with its key missing or blank", (name) => {
    vi.stubEnv("ASSISTANT_PROVIDER", name);
    expect(resolveChatProvider("a@x.test", "development")).toEqual({ unavailable: "NO_PROVIDER" });
    vi.stubEnv(name === "mistral" ? "MISTRAL_API_KEY" : "DEEPSEEK_API_KEY", "   ");
    expect(resolveChatProvider("a@x.test", "development")).toEqual({ unavailable: "NO_PROVIDER" });
  });

  it("the other provider's key doesn't count", () => {
    vi.stubEnv("ASSISTANT_PROVIDER", "mistral");
    vi.stubEnv("DEEPSEEK_API_KEY", "k");
    expect(resolveChatProvider("a@x.test", "development")).toEqual({ unavailable: "NO_PROVIDER" });
  });
});

describe("a configured provider resolves", () => {
  it("Mistral for any account, in production too", () => {
    vi.stubEnv("ASSISTANT_PROVIDER", "mistral");
    vi.stubEnv("MISTRAL_API_KEY", "k");
    for (const env of ["production", "development"]) {
      const r = resolveChatProvider("someone@example.com", env);
      expect("provider" in r && r.meta.key).toBe("mistral");
    }
  });

  it("DeepSeek for a .test account outside production", () => {
    vi.stubEnv("ASSISTANT_PROVIDER", "deepseek");
    vi.stubEnv("DEEPSEEK_API_KEY", "k");
    const r = resolveChatProvider("a@x.test", "development");
    expect("provider" in r && r.meta.key).toBe("deepseek");
  });

  it("the fake needs no key", () => {
    vi.stubEnv("ASSISTANT_PROVIDER", "fake");
    const r = resolveChatProvider("someone@example.com", "development");
    expect("provider" in r && r.meta.key).toBe("fake");
  });
});

describe("the production refusals (AC-21)", () => {
  it("DeepSeek in production is the fence, logged without content, even for a .test account", () => {
    vi.stubEnv("ASSISTANT_PROVIDER", "deepseek");
    vi.stubEnv("DEEPSEEK_API_KEY", "secret-key");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(resolveChatProvider("a@x.test", "production")).toEqual({ unavailable: "TEST_DATA_FENCE" });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(JSON.parse(warn.mock.calls[0][0] as string)).toEqual({
      event: "assistant_fence_refused",
      reason: "production",
      provider: "deepseek",
    });
  });

  it("DeepSeek for a non-.test account is the fence", () => {
    vi.stubEnv("ASSISTANT_PROVIDER", "deepseek");
    vi.stubEnv("DEEPSEEK_API_KEY", "k");
    expect(resolveChatProvider("a@example.com", "development")).toEqual({ unavailable: "TEST_DATA_FENCE" });
  });

  it("the fake in production reads as no provider, and logs nothing", () => {
    vi.stubEnv("ASSISTANT_PROVIDER", "fake");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(configuredProvider("production")).toBeNull();
    expect(resolveChatProvider("a@x.test", "production")).toEqual({ unavailable: "NO_PROVIDER" });
    expect(warn).not.toHaveBeenCalled();
  });
});

describe("the model pins (PD-8)", () => {
  it("are the two ids the plan names", () => {
    expect(DEEPSEEK_MODEL).toBe("deepseek-v4-pro");
    expect(MISTRAL_MODEL).toBe("mistral-large-2512");
  });
});
