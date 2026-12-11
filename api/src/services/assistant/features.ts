/** Per-account feature allowance and switch (spec AC-1, AC-2). Allowance is written here and by the script only. */
import type { PrismaClient } from "@prisma/client";

export const FEATURE_KEYS = ["assistant"] as const;
export type FeatureKey = (typeof FEATURE_KEYS)[number];

export function isFeatureKey(key: unknown): key is FeatureKey {
  return typeof key === "string" && (FEATURE_KEYS as readonly string[]).includes(key);
}

export function getFeature(prisma: PrismaClient, userId: string, key: FeatureKey) {
  return prisma.userFeature.findUnique({ where: { userId_key: { userId, key } } });
}

/** Called by `scripts/assistantFeature.ts` and nothing in `graphql/` (fenced in assistantGuards.unit). */
export function allowFeature(prisma: PrismaClient, userId: string, key: FeatureKey) {
  return prisma.userFeature.upsert({
    where: { userId_key: { userId, key } },
    create: { userId, key, allowedAt: new Date() },
    update: { allowedAt: new Date() },
  });
}

/** Revoking turns the feature off at once (AC-6). */
export async function revokeFeature(prisma: PrismaClient, userId: string, key: FeatureKey) {
  await prisma.userFeature.updateMany({ where: { userId, key }, data: { allowedAt: null, onAt: null } });
}

/** The person's switch. Never touches allowance; a row that isn't there stays absent. */
export async function setFeatureOn(prisma: PrismaClient, userId: string, key: FeatureKey, on: boolean) {
  await prisma.userFeature.updateMany({ where: { userId, key }, data: { onAt: on ? new Date() : null } });
}
