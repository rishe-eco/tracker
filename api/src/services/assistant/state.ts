/** What the assistant reports about one account (spec AC-3), and the one place the switch is decided. */
import type { PrismaClient } from "@prisma/client";
import { AREA_LIST, AREA_LIST_VERSION, configuredProvider, configuredTranscriptionProvider } from "./config";
import { diffConsent, getConsent } from "./consent";
import type { AssistantOffReason } from "./errors";
import { fenceRefusal, type FenceReason } from "./fence";
import { getFeature } from "./features";
import type { ProviderMeta } from "./config";

export interface AssistantState {
  allowed: boolean;
  on: boolean;
  consented: boolean;
  consentOutOfDate: boolean;
  consentChanges: string[];
  available: boolean;
  unavailableReason: "NO_PROVIDER" | "TEST_DATA_FENCE" | null;
  provider: { key: string } | null;
  transcriptionProvider: string | null;
  areas: string[];
  areaListVersion: string;
  hasConversations: boolean;
}

export interface AssistantSwitch {
  state: AssistantState;
  /** The first reason, in PD-5's order, an `on`-class operation is refused; null when none. */
  offReason: AssistantOffReason | null;
  /** Set with `TEST_DATA_FENCE`, so the guard can log it without content. */
  fence: { provider: ProviderMeta; reason: FenceReason } | null;
}

export async function loadAssistantSwitch(prisma: PrismaClient, userId: string): Promise<AssistantSwitch> {
  const [user, feature, consent, conversation] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { email: true } }),
    getFeature(prisma, userId, "assistant"),
    getConsent(prisma, userId),
    prisma.assistantConversation.findFirst({ where: { userId }, select: { id: true } }),
  ]);

  const provider = configuredProvider();
  const refusal = provider ? fenceRefusal(provider, user?.email) : null;
  const unavailableReason = !provider ? "NO_PROVIDER" : refusal ? "TEST_DATA_FENCE" : null;

  const allowed = !!feature?.allowedAt;
  const on = allowed && !!feature?.onAt;
  const consentChanges = consent
    ? diffConsent({
        provider: consent.provider,
        transcriptionProvider: consent.transcriptionProvider,
        areaListVersion: consent.areaListVersion,
      })
    : [];
  const consentCurrent = !!consent && consentChanges.length === 0;

  const state: AssistantState = {
    allowed,
    on,
    consented: !!consent,
    consentOutOfDate: !!consent && consentChanges.length > 0,
    consentChanges,
    available: unavailableReason === null,
    unavailableReason,
    provider: provider ? { key: provider.key } : null,
    transcriptionProvider: configuredTranscriptionProvider(),
    areas: [...AREA_LIST],
    areaListVersion: AREA_LIST_VERSION,
    hasConversations: !!conversation,
  };

  // PD-5's order, with one exception: with no provider at all, a stale consent
  // is only a side effect (its provider differs from "none"), so NO_PROVIDER is the cause named.
  const offReason: AssistantOffReason | null = !allowed
    ? "NOT_ALLOWED"
    : !on
      ? "NOT_ON"
      : unavailableReason === "NO_PROVIDER"
        ? "NO_PROVIDER"
        : !consentCurrent
          ? "CONSENT"
          : (unavailableReason ?? null);

  return {
    state,
    offReason,
    fence: provider && refusal ? { provider, reason: refusal } : null,
  };
}
