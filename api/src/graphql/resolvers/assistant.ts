/**
 * The assistant's switch and consent (AA0). Every resolver is wrapped by its
 * guard class from `services/assistant/guards.ts`, whose table names the class.
 * Nothing here writes allowance: that is the script's (AC-2).
 */
import { acceptConsent, getConsent, diffConsent, withdrawConsent } from "../../services/assistant/consent";
import { assistantOff, consentNeeded } from "../../services/assistant/errors";
import { setFeatureOn } from "../../services/assistant/features";
import { guard } from "../../services/assistant/guards";
import { loadAssistantSwitch } from "../../services/assistant/state";

const state = async (ctx: any) => (await loadAssistantSwitch(ctx.prisma, ctx.user.id)).state;

export const assistantQueryResolvers = {
  assistantState: guard("state")((_, __: any, ctx) => state(ctx)),
};

export const assistantMutationResolvers = {
  /** Off always; on only with current consent, and only where a provider can serve this account. */
  setAssistantOn: guard("allowed")(async (_, { on }: { on: boolean }, ctx) => {
    if (on) {
      const now = await loadAssistantSwitch(ctx.prisma, ctx.user.id);
      if (now.state.unavailableReason) throw assistantOff(now.state.unavailableReason);
      const consent = await getConsent(ctx.prisma, ctx.user.id);
      const current = consent && diffConsent(consent).length === 0;
      if (!current) throw consentNeeded();
    }
    await setFeatureOn(ctx.prisma, ctx.user.id, "assistant", on);
    return state(ctx);
  }),

  /** Consent to what the dialog showed (PD-24); records it and turns the assistant on. */
  acceptAssistantConsent: guard("allowed")(
    async (_, args: { provider: string; transcriptionProvider?: string | null; areaListVersion: string }, ctx) => {
      const now = await loadAssistantSwitch(ctx.prisma, ctx.user.id);
      if (now.state.unavailableReason) throw assistantOff(now.state.unavailableReason);
      await acceptConsent(ctx.prisma, ctx.user.id, args);
      return state(ctx);
    }
  ),

  withdrawAssistantConsent: guard("allowed")(async (_, __: any, ctx) => {
    await withdrawConsent(ctx.prisma, ctx.user.id);
    return state(ctx);
  }),
};
