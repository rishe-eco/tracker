/** Consent: stored with its date and what it was for (spec AC-9). */
import type { PrismaClient } from "@prisma/client";
import { AREA_LIST_VERSION, configuredProvider, configuredTranscriptionProvider } from "./config";
import { consentChanged } from "./errors";
import { FEATURE_KEYS } from "./features";

export type ConsentChange = "provider" | "transcriptionProvider" | "areaListVersion";

/** What the server would ask consent for right now. */
export function currentConsentValues() {
  return {
    provider: configuredProvider()?.key ?? null,
    transcriptionProvider: configuredTranscriptionProvider(),
    areaListVersion: AREA_LIST_VERSION,
  };
}

/** The names, among the three, that differ between a stored (or shown) consent and the server's now. */
export function diffConsent(
  given: { provider: string | null; transcriptionProvider: string | null; areaListVersion: string },
  now = currentConsentValues()
): ConsentChange[] {
  const changes: ConsentChange[] = [];
  if (given.provider !== now.provider) changes.push("provider");
  if (given.transcriptionProvider !== now.transcriptionProvider) changes.push("transcriptionProvider");
  if (given.areaListVersion !== now.areaListVersion) changes.push("areaListVersion");
  return changes;
}

export function getConsent(prisma: PrismaClient, userId: string) {
  return prisma.assistantConsent.findUnique({ where: { userId } });
}

/**
 * Accepting records consent to what the dialog showed (PD-24, D-19): if any of
 * the three differs from the server's, nothing is stored and the dialog reloads.
 * The caller has already refused when no provider is configured.
 */
export async function acceptConsent(
  prisma: PrismaClient,
  userId: string,
  shown: { provider: string; transcriptionProvider?: string | null; areaListVersion: string }
) {
  const now = currentConsentValues();
  const changes = diffConsent(
    { provider: shown.provider, transcriptionProvider: shown.transcriptionProvider ?? null, areaListVersion: shown.areaListVersion },
    now
  );
  if (changes.length) throw consentChanged(changes);
  const at = new Date();
  const values = { provider: now.provider!, transcriptionProvider: now.transcriptionProvider, areaListVersion: now.areaListVersion };
  await prisma.$transaction([
    prisma.assistantConsent.upsert({
      where: { userId },
      create: { userId, acceptedAt: at, ...values },
      update: { acceptedAt: at, ...values },
    }),
    prisma.userFeature.updateMany({ where: { userId, key: FEATURE_KEYS[0] }, data: { onAt: at } }),
  ]);
}

/** Deletes consent and turns the assistant off (AC-10). Conversations stay. */
export async function withdrawConsent(prisma: PrismaClient, userId: string) {
  await prisma.$transaction([
    prisma.assistantConsent.deleteMany({ where: { userId } }),
    prisma.userFeature.updateMany({ where: { userId, key: FEATURE_KEYS[0] }, data: { onAt: null } }),
  ]);
}
