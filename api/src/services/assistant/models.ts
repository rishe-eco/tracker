/** The pinned model ids (build plan PD-8). Change a pin here and nowhere else. */

export const DEEPSEEK_MODEL = "deepseek-v4-pro";

/** PROVISIONAL: Mistral's docs failed TLS and Large 4's id wasn't confirmed. AA11's first step lists the models with the founder's key and repins here. */
export const MISTRAL_MODEL = "mistral-large-2512";

/** The model a provider key is pinned to, for the turn's record (AC-20). `fake` has no real model. */
export function modelFor(providerKey: string): string | null {
  switch (providerKey) {
    case "deepseek":
      return DEEPSEEK_MODEL;
    case "mistral":
      return MISTRAL_MODEL;
    case "fake":
      return "fake";
    default:
      return null;
  }
}
