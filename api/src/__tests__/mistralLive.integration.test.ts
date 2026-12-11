/**
 * AC-26: a live Mistral smoke test, run only when MISTRAL_API_KEY is set. CI
 * has no key, so it skips there with a line saying so.
 */

import { describe, expect, it } from "vitest";
import { createMistralProvider } from "../services/assistant/providers/mistral";

const apiKey = process.env.MISTRAL_API_KEY?.trim();

// A skipped test prints nothing, so the line comes from a test that runs only without the key.
it.runIf(!apiKey)("says why the live test is skipped", () => {
  console.log("mistralLive: skipped, MISTRAL_API_KEY is not set.");
});

describe.skipIf(!apiKey)("Mistral, live (AC-26)", () => {
  it("answers a plain message", async () => {
    const r = await createMistralProvider({ apiKey: apiKey! }).complete({
      messages: [{ role: "user", content: "Reply with the single word: ready." }],
    });
    expect(r.raw.status).toBe(200);
    expect(r.text.length).toBeGreaterThan(0);
  }, 60_000);
});
