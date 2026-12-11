/**
 * The assistant's read tools: names, JSON schemas and handlers, and the only
 * tool list there is (build plan §5 AA2). The registry wraps nothing: each
 * handler file ends `return pass(…)`, and `assistantSightFence.unit` reads them.
 */
import type { ToolDefinition } from "../providers/types";
import { DATE_PROP, LIMIT_PROP, schema } from "./args";
import { handle as dayList } from "./read/dayList";
import { handle as getAction } from "./read/getAction";
import { handle as getGoal } from "./read/getGoal";
import { handle as getJournalEntries } from "./read/getJournalEntries";
import { handle as getProject } from "./read/getProject";
import { handle as listActions } from "./read/listActions";
import { handle as listFeelingsNeedsLoop } from "./read/listFeelingsNeedsLoop";
import { handle as listFocusPeriods } from "./read/listFocusPeriods";
import { handle as listGoals } from "./read/listGoals";
import { handle as listIntervalsRoutines } from "./read/listIntervalsRoutines";
import { handle as listJournals } from "./read/listJournals";
import { handle as listNoticing } from "./read/listNoticing";
import { handle as listNotes, NOTE_ENTITY_TYPES } from "./read/listNotes";
import { handle as listProjects } from "./read/listProjects";
import { handle as listSessionRecords } from "./read/listSessionRecords";
import { handle as listTimeThemesTags } from "./read/listTimeThemesTags";
import type { ReadHandler } from "./read/types";

export interface RegisteredTool extends ToolDefinition {
  handler: ReadHandler;
}

const id = (what: string) => ({ type: "string", description: `The id of the ${what}.` });
const range = {
  fromDate: DATE_PROP("First day"),
  toDate: DATE_PROP("Last day, at most 92 days after the first"),
};

export const READ_TOOLS: RegisteredTool[] = [
  { name: "list_goals", description: "The person's goals, each with its milestones.", parameters: schema({ limit: LIMIT_PROP }), handler: listGoals },
  { name: "get_goal", description: "One goal with its milestones (each with its projects), the projects directly under the goal, and its child goals.", parameters: schema({ goalId: id("goal") }, ["goalId"]), handler: getGoal },
  {
    name: "list_projects",
    description: "The person's projects, all or under one goal.",
    parameters: schema({ goalId: id("goal to list the projects of"), limit: LIMIT_PROP }),
    handler: listProjects,
  },
  { name: "get_project", description: "One project with its actions.", parameters: schema({ projectId: id("project") }, ["projectId"]), handler: getProject },
  {
    name: "list_actions",
    description: "Actions planned in a date range (at most 92 days), or the actions of one project. Give a range, a project, or both.",
    parameters: schema({ ...range, projectId: id("project"), limit: LIMIT_PROP }),
    handler: listActions,
  },
  { name: "get_action", description: "One action with its project and tags.", parameters: schema({ actionId: id("action") }, ["actionId"]), handler: getAction },
  {
    name: "day_list",
    description: "The person's list for one day, in the order they will see it, with which rows are crossed out or overlap.",
    parameters: schema({ date: DATE_PROP("The day") }, ["date"]),
    handler: dayList,
  },
  {
    name: "list_intervals_routines",
    description: "The person's intervals and routines (repeating things).",
    parameters: schema({ limit: LIMIT_PROP }),
    handler: listIntervalsRoutines,
  },
  {
    name: "list_notes",
    description: "The person's notes on one item.",
    parameters: schema(
      { entityType: { type: "string", enum: [...NOTE_ENTITY_TYPES], description: "What kind of item the notes are on." }, entityId: id("item"), limit: LIMIT_PROP },
      ["entityType", "entityId"]
    ),
    handler: listNotes,
  },
  {
    name: "list_session_records",
    description: "The person's rhythm sessions and their look-back answers, by date range (at most 92 days) or the latest.",
    parameters: schema({ ...range, limit: LIMIT_PROP }),
    handler: listSessionRecords,
  },
  { name: "list_time_themes_tags", description: "The person's Time Themes and tags.", parameters: schema({ limit: LIMIT_PROP }), handler: listTimeThemesTags },
  { name: "list_focus_periods", description: "The person's focus periods and the projects in each.", parameters: schema({ limit: LIMIT_PROP }), handler: listFocusPeriods },
  {
    name: "list_journals",
    description: "The person's own journals. Journals shared with anyone else are not available.",
    parameters: schema({ includeArchived: { type: "boolean", description: "Include archived journals (default false)." }, limit: LIMIT_PROP }),
    handler: listJournals,
  },
  {
    name: "get_journal_entries",
    description: "Entries of one of the person's own journals, newest first, optionally within a date range (at most 92 days).",
    parameters: schema(
      { journalId: id("journal"), ...range, includeArchived: { type: "boolean", description: "Include archived entries (default false)." }, limit: LIMIT_PROP },
      ["journalId"]
    ),
    handler: getJournalEntries,
  },
  { name: "list_noticing", description: "The person's Noticing: the day-one frame, and each sitting's passes (place, what they saw, the need, the small thing and what they had to give). Never the people named, the catches or the Reflect handoff.", parameters: schema({ limit: LIMIT_PROP }), handler: listNoticing },
  {
    name: "list_feelings_needs_loop",
    description: "The person's Feelings & Needs sittings and what they wrote.",
    parameters: schema({ limit: LIMIT_PROP }),
    handler: listFeelingsNeedsLoop,
  },
];

export function findTool(name: string): RegisteredTool | undefined {
  return READ_TOOLS.find((t) => t.name === name);
}

/** What the provider is told: no handlers. */
export function toolDefinitions(): ToolDefinition[] {
  return READ_TOOLS.map(({ name, description, parameters }) => ({ name, description, parameters }));
}
