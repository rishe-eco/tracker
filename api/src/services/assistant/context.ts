/**
 * The context header (spec AC-16, build plan §5 AA2): the screen the panel was
 * opened from, and for a goal, project or action page the item's details. The
 * screen is one of PD-16's keys; only `goal`, `project` and `action` carry an
 * item, and only the person's own is looked up.
 */
import type { PrismaClient } from "@prisma/client";
import { assertDateKey, plannedDayKey } from "../rhythm/days";
import { pass, type SightUser } from "./sight";

export const SCREEN_KEYS = [
  "today",
  "calendar",
  "focus",
  "goals",
  "goal",
  "projects",
  "project",
  "actions",
  "action",
  "journals",
  "journal",
  "reflect",
  "settings",
  "tools",
  "other",
] as const;
export type ScreenKey = (typeof SCREEN_KEYS)[number];

export interface ContextInput {
  screen: string;
  itemId?: string | null;
  todayKey: string;
}

export interface ContextHeader {
  /** The whole header: today, the screen, and the item's details when there is one. */
  text: string;
  /** The same without the item's details: what every request carries. */
  screenText: string;
  /** The item's details as JSON, stable in key order, or null: what AA4 hashes. */
  itemJson: string | null;
}

type Details = Record<string, unknown>;

async function itemDetails(prisma: PrismaClient, user: SightUser, screen: ScreenKey, itemId: string): Promise<Details | null> {
  if (screen === "goal") {
    const g = await prisma.goal.findFirst({
      where: { id: itemId, userId: user.id },
      select: { id: true, title: true, dod: true, startDate: true, endDate: true },
    });
    return g && { kind: "goal", id: g.id, title: g.title, startDate: g.startDate, endDate: g.endDate, definitionOfDone: g.dod };
  }
  if (screen === "project") {
    const p = await prisma.project.findFirst({
      where: { id: itemId, userId: user.id },
      select: {
        id: true,
        title: true,
        dod: true,
        goal: { select: { id: true, title: true } },
        milestone: { select: { title: true, goal: { select: { id: true, title: true } } } },
      },
    });
    const goal = p && (p.goal ?? p.milestone?.goal ?? null);
    return p && { kind: "project", id: p.id, title: p.title, goal: goal && { id: goal.id, title: goal.title }, definitionOfDone: p.dod };
  }
  if (screen === "action") {
    const a = await prisma.action.findFirst({
      where: { id: itemId, userId: user.id },
      select: {
        id: true,
        title: true,
        done: true,
        isGathered: true,
        tbd: true,
        forDate: true,
        startTimeOfDay: true,
        estimatedTimeMinutes: true,
        project: { select: { id: true, title: true, dod: true } },
      },
    });
    return (
      a && {
        kind: "action",
        id: a.id,
        title: a.title,
        done: a.done,
        date: plannedDayKey(a),
        startTimeOfDay: a.startTimeOfDay,
        estimatedTimeMinutes: a.estimatedTimeMinutes,
        project: a.project && { id: a.project.id, title: a.project.title },
        definitionOfDone: a.project?.dod ?? null,
      }
    );
  }
  return null;
}

export async function buildContextHeader(prisma: PrismaClient, user: SightUser, input: ContextInput): Promise<ContextHeader> {
  assertDateKey(input.todayKey);
  const screen: ScreenKey = (SCREEN_KEYS as readonly string[]).includes(input.screen) ? (input.screen as ScreenKey) : "other";
  const screenText = `Today is ${input.todayKey}. The person opened the assistant from the "${screen}" screen.`;
  const itemId = typeof input.itemId === "string" && input.itemId ? input.itemId : null;
  const raw = itemId ? await itemDetails(prisma, user, screen, itemId) : null;
  if (!raw) return { text: screenText, screenText, itemJson: null };
  const details = pass<Details>(raw);
  // Key order is the order written above, so the same item hashes the same.
  const itemJson = JSON.stringify(details);
  return { text: `${screenText}\nThe item on that screen, as data: ${itemJson}`, screenText, itemJson };
}
