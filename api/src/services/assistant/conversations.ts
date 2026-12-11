/**
 * Conversations, as the owner reads and deletes them (AC-54, AC-55, AC-56,
 * AC-58, AC-85). None of it calls a provider, so none of it needs the switch.
 * The wire shape is built here: dates as ISO strings, and nothing the turn
 * recorded for the scripts (provider, model, duration, tool rounds).
 */
import type { PrismaClient } from "@prisma/client";
import { ensureOwned } from "../../graphql/auth";
import { markLostTurns } from "./turns";

export const PREVIEW_CHARS = 80;

export interface WireTurn {
  id: string;
  role: string;
  status: string;
  text: string | null;
  failureCode: string | null;
  replyToTurnId: string | null;
  createdAt: string;
}

export interface WireConversation {
  id: string;
  createdAt: string;
  updatedAt: string;
  turns: WireTurn[];
  /** An assistant turn is still being answered. */
  pending: boolean;
}

export interface WireSummary {
  id: string;
  preview: string;
  createdAt: string;
  updatedAt: string;
}

/** Newest first by `updatedAt`; the preview is the first person turn, cut at 80 characters. The list never loads turns. */
export async function listConversations(prisma: PrismaClient, userId: string): Promise<WireSummary[]> {
  const conversations = await prisma.assistantConversation.findMany({
    where: { userId },
    orderBy: { updatedAt: "desc" },
    select: { id: true, createdAt: true, updatedAt: true },
  });
  if (conversations.length === 0) return [];
  // One indexed read per conversation ([conversationId, createdAt]). Prisma's `distinct` would send no DISTINCT
  // to SQLite and read every person turn the account ever sent, dropping all but the first in the engine.
  const firsts = await Promise.all(
    conversations.map((c) =>
      prisma.assistantTurn.findFirst({
        where: { conversationId: c.id, role: "person" },
        orderBy: { createdAt: "asc" },
        select: { text: true },
      })
    )
  );
  const previewOf = new Map(conversations.map((c, i) => [c.id, Array.from(firsts[i]?.text ?? "").slice(0, PREVIEW_CHARS).join("")]));
  return conversations.map((c) => ({
    id: c.id,
    preview: previewOf.get(c.id) ?? "",
    createdAt: c.createdAt.toISOString(),
    updatedAt: c.updatedAt.toISOString(),
  }));
}

/** One conversation, a null id meaning the latest, or null when there is none. A pending turn past 90 s is marked lost first (D-15). */
export async function readConversation(prisma: PrismaClient, userId: string, id: string | null | undefined): Promise<WireConversation | null> {
  let conversationId: string;
  if (id) {
    const found = await prisma.assistantConversation.findUnique({ where: { id }, select: { id: true, userId: true } });
    ensureOwned(found, { user: { id: userId } });
    conversationId = found.id;
  } else {
    const latest = await prisma.assistantConversation.findFirst({ where: { userId }, orderBy: { updatedAt: "desc" }, select: { id: true } });
    if (!latest) return null;
    conversationId = latest.id;
  }
  await markLostTurns(prisma, { conversationId });
  const conversation = await prisma.assistantConversation.findUnique({
    where: { id: conversationId },
    include: { turns: { orderBy: { createdAt: "asc" } } },
  });
  if (!conversation) return null; // deleted while it was being read
  // A retried failure is kept for the provider run and hidden here (PD-15).
  const visible = conversation.turns.filter((t) => !(t.role === "assistant" && t.status === "failed" && t.retriedAt));
  return {
    id: conversation.id,
    createdAt: conversation.createdAt.toISOString(),
    updatedAt: conversation.updatedAt.toISOString(),
    turns: visible.map((t) => ({
      id: t.id,
      role: t.role,
      status: t.status,
      text: t.text,
      failureCode: t.failureCode,
      replyToTurnId: t.replyToTurnId,
      createdAt: t.createdAt.toISOString(),
    })),
    pending: visible.some((t) => t.status === "pending"),
  };
}

/** Its turns and proposals go with it (cascade); the usage record is untouched. */
export async function deleteConversation(prisma: PrismaClient, userId: string, id: string): Promise<boolean> {
  const found = await prisma.assistantConversation.findUnique({ where: { id }, select: { id: true, userId: true } });
  ensureOwned(found, { user: { id: userId } });
  await prisma.assistantConversation.deleteMany({ where: { id, userId } });
  return true;
}

export async function deleteAllConversations(prisma: PrismaClient, userId: string): Promise<boolean> {
  await prisma.assistantConversation.deleteMany({ where: { userId } });
  return true;
}
