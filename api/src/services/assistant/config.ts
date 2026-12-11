/**
 * The assistant's provider configuration: metadata only (AA0). No adapter, no
 * model id, no request: those arrive in AA1. Read from `process.env` on every
 * call, never at import, so a test can set a variable and see it.
 */

export interface ProviderMeta {
  key: string;
  /** The environment variable holding this provider's API key. */
  keyVar: string;
  /** Never sees personal data (spec AC-21, AC-22): refused in production and for any non-`.test` account. */
  testDataOnly: boolean;
}

const PROVIDERS: Record<string, ProviderMeta> = {
  deepseek: { key: "deepseek", keyVar: "DEEPSEEK_API_KEY", testDataOnly: true },
  mistral: { key: "mistral", keyVar: "MISTRAL_API_KEY", testDataOnly: false },
};

/**
 * The configured chat provider, or null when `ASSISTANT_PROVIDER` is unset,
 * names no known provider, or its key variable is empty (spec AC-19: the
 * assistant reports itself unavailable and nothing throws).
 */
export function configuredProvider(): ProviderMeta | null {
  const name = process.env.ASSISTANT_PROVIDER?.trim().toLowerCase();
  if (!name) return null;
  const meta = Object.prototype.hasOwnProperty.call(PROVIDERS, name) ? PROVIDERS[name] : undefined;
  if (!meta) return null;
  if (!process.env[meta.keyVar]?.trim()) return null;
  return meta;
}

/** The transcription provider's name, or null when none is set (voice arrives in AA12b). */
export function configuredTranscriptionProvider(): string | null {
  return process.env.ASSISTANT_TRANSCRIPTION_PROVIDER?.trim().toLowerCase() || null;
}

/**
 * What the assistant reads, by key (spec §4.2, AC-12). Copy for each key lives in
 * the client; changing this list, or its version, takes consent again (AC-9).
 * Reflect and journals shared with anyone are never on it.
 */
export const AREA_LIST = [
  "goals",
  "projects",
  "actions",
  "intervalsRoutines",
  "notes",
  "sessionRecords",
  "timeThemesTags",
  "focusPeriods",
  "journals",
  "noticing",
  "feelingsNeeds",
] as const;

export const AREA_LIST_VERSION = "1";
