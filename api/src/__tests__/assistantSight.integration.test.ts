/**
 * AC-11, AC-12, AC-15 and the dynamic half of AC-13 and AC-14: every read tool
 * on the assistant seed returns the person's own rows, a second account's never,
 * and no tool's output holds either marker. A journal shared between two calls
 * is gone from the second, and an access row in another case still counts.
 */

import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { clearDb, prisma } from "../test/helpers";
import { MARKER_REFLECT, MARKER_SHARED, SEED_EMAIL, SEED_PARTNER_EMAIL, seedAssistantTest } from "../scripts/seedAssistantTest";
import { dateKeyToDate } from "../services/focusPeriods";
import { findTool, READ_TOOLS } from "../services/assistant/tools/registry";
import { ToolArgumentError } from "../services/assistant/tools/args";
import { sight, type SightUser } from "../services/assistant/sight";
import { buildContextHeader, SCREEN_KEYS } from "../services/assistant/context";

const NOW = new Date("2031-03-10T09:00:00.000Z");
const TODAY = "2031-03-10";
const OTHER_MARKER = "OTHER-ACCOUNT-5Z";

let me: SightUser;
let other: SightUser;
let ids: { goal: string; books: string; project: string; action: string; sharedJournal: string; privateJournal: string };
let otherIds: { goal: string; project: string; action: string; journal: string };

async function call(name: string, args: unknown = {}, user: SightUser = me): Promise<any> {
  const tool = findTool(name);
  if (!tool) throw new Error(`no tool ${name}`);
  return tool.handler(prisma, user, args);
}

beforeEach(async () => {
  await clearDb();
  vi.spyOn(console, "log").mockImplementation(() => {});
  const seeded = await seedAssistantTest(prisma, { password: "a-test-only-password", now: NOW, nodeEnv: "development" });
  me = { id: seeded.userId, email: SEED_EMAIL };

  const goal = await prisma.goal.findFirstOrThrow({ where: { userId: me.id, title: "Launch the garden stall" } });
  const books = await prisma.goal.findFirstOrThrow({ where: { userId: me.id, title: "Read twelve books" } });
  const project = await prisma.project.findFirstOrThrow({ where: { userId: me.id, title: "Build the stand" } });
  const action = await prisma.action.findFirstOrThrow({ where: { userId: me.id, title: "Buy timber" } });
  const sharedJournal = await prisma.journal.findFirstOrThrow({ where: { title: { contains: MARKER_SHARED } } });
  const privateJournal = await prisma.journal.findFirstOrThrow({ where: { title: "Private notes" } });
  ids = { goal: goal.id, books: books.id, project: project.id, action: action.id, sharedJournal: sharedJournal.id, privateJournal: privateJournal.id };

  // The person's own rows the seed doesn't write: a day answer, an interval, a routine, a theme, a tag, a focus period.
  await prisma.dayRecord.create({ data: { userId: me.id, actionId: action.id, dateKey: "2031-03-11", answer: "happened", answeredAt: NOW } });
  await prisma.interval.create({
    data: { userId: me.id, title: "Water the seedlings", estimatedTimeMinutes: 10, repeatValue: 2, repeatUnit: "day", customRepeatRule: JSON.stringify({ unit: "week", daysOfWeek: [1] }) },
  });
  await prisma.routine.create({ data: { userId: me.id, title: "Morning stretch", estimatedTimeMinutes: 15, timeOfDayBlocks: JSON.stringify(["07:00"]) } });
  const tag = await prisma.tag.create({ data: { userId: me.id, name: "outdoors", color: "green" } });
  await prisma.timeTheme.create({ data: { userId: me.id, title: "Market mornings", startTimeOfDay: "08:00", endTimeOfDay: "12:00", tags: { connect: { id: tag.id } } } });
  const period = await prisma.focusPeriod.create({
    data: { userId: me.id, title: "Build month", startDate: dateKeyToDate("2031-03-10"), endDate: dateKeyToDate("2031-04-10") },
  });
  await prisma.focusPeriodProject.create({ data: { focusPeriodId: period.id, projectId: project.id } });

  // A second account with rows of every kind, all carrying a word the first must never see.
  const o = await prisma.user.create({ data: { email: "other@assistant.test", name: "Other", password: "x" } });
  other = { id: o.id, email: o.email };
  const oGoal = await prisma.goal.create({ data: { userId: o.id, title: `Goal ${OTHER_MARKER}`, dod: OTHER_MARKER } });
  await prisma.milestone.create({ data: { goalId: oGoal.id, title: `Milestone ${OTHER_MARKER}`, order: 0 } });
  const oProject = await prisma.project.create({ data: { userId: o.id, title: `Project ${OTHER_MARKER}`, goalId: oGoal.id } });
  const oAction = await prisma.action.create({
    data: { userId: o.id, projectId: oProject.id, title: `Action ${OTHER_MARKER}`, tbd: dateKeyToDate("2031-03-11"), firstDueKey: "2031-03-11", estimatedTimeMinutes: 20 },
  });
  // Trap 3: a note of the other account's, on the first account's own action.
  await prisma.note.create({ data: { userId: o.id, entityType: "action", entityId: action.id, body: OTHER_MARKER } });
  await prisma.note.create({ data: { userId: o.id, entityType: "action", entityId: oAction.id, body: OTHER_MARKER } });
  await prisma.dayRecord.create({ data: { userId: o.id, actionId: oAction.id, dateKey: "2031-03-11", answer: "partly", answeredAt: NOW } });
  await prisma.rhythmSession.create({
    data: { userId: o.id, dateKey: "2031-03-08", lookBackFromKey: "2031-03-05", lookBackToKey: "2031-03-07", place: OTHER_MARKER, completedAt: NOW },
  });
  await prisma.interval.create({ data: { userId: o.id, title: OTHER_MARKER, estimatedTimeMinutes: 5 } });
  await prisma.routine.create({ data: { userId: o.id, title: OTHER_MARKER, estimatedTimeMinutes: 5 } });
  await prisma.tag.create({ data: { userId: o.id, name: OTHER_MARKER, color: "red" } });
  await prisma.timeTheme.create({ data: { userId: o.id, title: OTHER_MARKER, startTimeOfDay: "01:00", endTimeOfDay: "02:00" } });
  await prisma.focusPeriod.create({ data: { userId: o.id, title: OTHER_MARKER, startDate: dateKeyToDate("2031-03-10"), endDate: dateKeyToDate("2031-03-12") } });
  const oJournal = await prisma.journal.create({
    data: {
      title: `Journal ${OTHER_MARKER}`,
      accessList: { create: [{ userEmail: o.email }] },
      entries: { create: [{ body: OTHER_MARKER }] },
    },
  });
  await prisma.noticingSitting.create({
    data: { userId: o.id, completedAt: NOW, entries: { create: { passIndex: 0, observation: OTHER_MARKER } } },
  });
  await prisma.noticingFrame.create({ data: { userId: o.id, moment: OTHER_MARKER } });
  await prisma.loopSitting.create({
    data: { userId: o.id, completedAt: NOW, entries: { create: { passIndex: 0, smallAction: OTHER_MARKER } } },
  });
  otherIds = { goal: oGoal.id, project: oProject.id, action: oAction.id, journal: oJournal.id };
});

afterAll(async () => {
  await prisma.$disconnect();
});

/** Every tool, called for the person with arguments that reach their rows. */
function everyToolCall(): [name: string, args: unknown][] {
  return [
    ["list_goals", {}],
    ["get_goal", { goalId: ids.goal }],
    ["list_projects", {}],
    ["get_project", { projectId: ids.project }],
    ["list_actions", { fromDate: TODAY, toDate: "2031-03-16" }],
    ["get_action", { actionId: ids.action }],
    ["day_list", { date: "2031-03-11" }],
    ["list_intervals_routines", {}],
    ["list_notes", { entityType: "action", entityId: ids.action }],
    ["list_session_records", {}],
    ["list_time_themes_tags", {}],
    ["list_focus_periods", {}],
    ["list_journals", { includeArchived: true }],
    ["get_journal_entries", { journalId: ids.privateJournal }],
    ["get_journal_entries", { journalId: ids.sharedJournal }],
    ["list_noticing", {}],
    ["list_feelings_needs_loop", {}],
  ];
}

describe("the registry", () => {
  it("holds the sixteen read tools, each with a closed schema", () => {
    expect(READ_TOOLS.map((t) => t.name).sort()).toEqual(
      [
        "day_list",
        "get_action",
        "get_goal",
        "get_journal_entries",
        "get_project",
        "list_actions",
        "list_feelings_needs_loop",
        "list_focus_periods",
        "list_goals",
        "list_intervals_routines",
        "list_journals",
        "list_notes",
        "list_noticing",
        "list_projects",
        "list_session_records",
        "list_time_themes_tags",
      ].sort()
    );
    for (const t of READ_TOOLS) {
      expect(t.parameters.type).toBe("object");
      const props = t.parameters.properties as Record<string, unknown>;
      expect(props).toBeTypeOf("object");
      if (Object.keys(props).length > 0) expect(t.parameters.additionalProperties).toBe(false);
    }
  });
});

describe("each tool returns the person's rows (AC-12)", () => {
  it("goals, with milestones, and both project scopes", async () => {
    const goals = (await call("list_goals")).goals;
    expect(goals.map((g: any) => g.title).sort()).toEqual(["Launch the garden stall", "Read twelve books"]);
    expect(goals.find((g: any) => g.id === ids.goal).milestones.map((m: any) => m.title)).toEqual(["First stand built", "Stall launched"]);
    expect(goals.find((g: any) => g.id === ids.goal).startDate).toBe(TODAY);

    const got = (await call("get_goal", { goalId: ids.goal })).goal;
    expect(got.title).toBe("Launch the garden stall");
    expect(got.projects.map((p: any) => p.title)).toEqual([]); // "Build the stand" hangs off a milestone, not the goal
    // ...so it comes back under that milestone, or the goal would read as having no projects.
    expect(got.milestones.find((m: any) => m.title === "First stand built").projects.map((p: any) => p.title)).toEqual(["Build the stand"]);
    expect(got.milestones.find((m: any) => m.title === "Stall launched").projects).toEqual([]);
    const projects = (await call("list_projects")).projects;
    expect(projects.map((p: any) => p.title).sort()).toEqual(["Build the stand", "Pick the reading list"]);
    expect((await call("list_projects", { goalId: ids.goal })).projects.map((p: any) => p.title)).toEqual(["Build the stand"]);
    expect((await call("list_projects", { goalId: ids.books })).projects.map((p: any) => p.title)).toEqual(["Pick the reading list"]);
  });

  it("a goal or project read never carries a linked journal", async () => {
    // The shared journal is linked to the goal; its fields must not come back by any route.
    const text = JSON.stringify([await call("list_goals"), await call("get_goal", { goalId: ids.goal }), await call("list_projects"), await call("get_project", { projectId: ids.project })]);
    expect(text).not.toContain("journals");
    expect(text).not.toContain("Stall plans");
  });

  it("a project with its actions, and an action with its project", async () => {
    const p = await call("get_project", { projectId: ids.project });
    expect(p.project.title).toBe("Build the stand");
    expect(p.actions).toHaveLength(7);
    expect(p.actions[0].plannedDate).toBe(TODAY);
    const a = (await call("get_action", { actionId: ids.action })).action;
    expect(a.title).toBe("Buy timber");
    expect(a.plannedDate).toBe("2031-03-11");
    expect(a.project.title).toBe("Build the stand");
  });

  it("actions by date range and by project", async () => {
    const week = (await call("list_actions", { fromDate: TODAY, toDate: "2031-03-12" })).actions;
    expect(week.map((a: any) => a.title)).toEqual(["Measure the car boot", "Buy timber", "Cut the legs"]);
    expect((await call("list_actions", { projectId: ids.project })).actions).toHaveLength(7);
    expect((await call("list_actions", { fromDate: "2031-06-01", toDate: "2031-06-02" })).actions).toEqual([]);
  });

  it("the day list is the service's, in its order", async () => {
    const d = await call("day_list", { date: "2031-03-11" });
    expect(d.rows.map((r: any) => r.title)).toEqual(["Buy timber"]);
    expect(d.rows[0]).toMatchObject({ projectTitle: "Build the stand", crossed: false, overlaps: false });
  });

  it("intervals and routines, notes, session records, themes and tags, focus periods", async () => {
    const ir = await call("list_intervals_routines");
    expect(ir.intervals.map((i: any) => i.title)).toEqual(["Water the seedlings"]);
    expect(ir.intervals[0].customRepeatRule).toEqual({ unit: "week", daysOfWeek: [1] });
    expect(ir.routines[0].timeOfDayBlocks).toEqual(["07:00"]);

    const notes = (await call("list_notes", { entityType: "action", entityId: ids.action })).notes;
    expect(notes.map((n: any) => n.body)).toEqual(["Ask about offcuts at the yard."]);

    const rec = await call("list_session_records");
    expect(rec.sessions).toHaveLength(1);
    expect(rec.sessions[0]).toMatchObject({ dateKey: "2031-03-07", completedAt: "2031-03-07" });
    expect(rec.answers).toHaveLength(1);
    expect(rec.answers[0]).toMatchObject({ answer: "happened", actionTitle: "Buy timber", crossed: false });
    expect((await call("list_session_records", { fromDate: "2031-04-01", toDate: "2031-04-30" })).answers).toEqual([]);

    const tt = await call("list_time_themes_tags");
    expect(tt.tags.map((t: any) => t.name)).toEqual(["outdoors"]);
    expect(tt.timeThemes[0].tags.map((t: any) => t.name)).toEqual(["outdoors"]);

    const fp = (await call("list_focus_periods")).focusPeriods;
    expect(fp).toHaveLength(1);
    expect(fp[0]).toMatchObject({ title: "Build month", startDate: "2031-03-10", endDate: "2031-04-10", projectIds: [ids.project] });
  });

  it("unshared journals and their entries, never the shared one", async () => {
    const journals = (await call("list_journals")).journals;
    expect(journals.map((j: any) => j.title)).toEqual(["Private notes"]);
    expect(journals[0].entryCount).toBe(1);
    const entries = await call("get_journal_entries", { journalId: ids.privateJournal });
    expect(entries.entries.map((e: any) => e.body)).toEqual(["The first Saturday went better than I expected."]);
    expect(await call("get_journal_entries", { journalId: ids.sharedJournal })).toEqual({ found: false });
  });

  it("Noticing and the loop, without the Reflect handoff or the people", async () => {
    const n = (await call("list_noticing")).sittings;
    expect(n).toHaveLength(1);
    expect(n[0].entries[0]).toEqual({ passIndex: 0, place: "the market", observation: "She slowed at the stall and smiled.", need: "connection", smallThing: null, capacityTags: null });
    const l = (await call("list_feelings_needs_loop")).sittings;
    expect(l[0].entries[0]).toMatchObject({ feelingWord: "nervous", need: "support", smallAction: "Ask my partner to come on the first Saturday." });
  });

  it("the Noticing tool returns the frame and what the person had, never the person, the catches or the handoff", async () => {
    const sitting = await prisma.noticingSitting.findFirstOrThrow({ where: { userId: me.id } });
    await prisma.noticingEntry.create({
      data: {
        sittingId: sitting.id,
        passIndex: 1,
        person: "NAMED-NEIGHBOUR",
        smallThing: "Carried her crate to the car.",
        capacityTags: JSON.stringify({ hands: ["lifting"] }),
        motiveNote: "HANDOFF-ANSWER",
        caughtTypes: JSON.stringify(["CAUGHT-TYPE-READ"]),
      },
    });
    await prisma.noticingFrame.create({
      data: { userId: me.id, moment: "A friend went quiet at dinner.", unsaidNeed: "rest", visibleCues: JSON.stringify(["went-quiet"]), completedAt: NOW },
    });
    const result = await call("list_noticing");
    expect(result.frame).toMatchObject({ moment: "A friend went quiet at dinner.", unsaidNeed: "rest", visibleCues: ["went-quiet"], wishedInstead: false });
    expect(result.sittings[0].entries[1]).toMatchObject({ smallThing: "Carried her crate to the car.", capacityTags: { hands: ["lifting"] } });
    const text = JSON.stringify(result);
    expect(text).not.toContain("NAMED-NEIGHBOUR");
    expect(text).not.toContain("HANDOFF-ANSWER");
    expect(text).not.toContain("CAUGHT-TYPE-READ");
  });
});

describe("a second account's rows never appear (AC-12)", () => {
  it("every tool, called for the person, lacks the other account's word", async () => {
    for (const [name, args] of everyToolCall()) {
      expect(JSON.stringify(await call(name, args)), name).not.toContain(OTHER_MARKER);
    }
  });

  it("the other account's ids answer as nothing", async () => {
    expect(await call("get_goal", { goalId: otherIds.goal })).toEqual({ found: false });
    expect(await call("get_project", { projectId: otherIds.project })).toEqual({ found: false });
    expect(await call("get_action", { actionId: otherIds.action })).toEqual({ found: false });
    expect(await call("get_journal_entries", { journalId: otherIds.journal })).toEqual({ found: false });
    expect((await call("list_actions", { projectId: otherIds.project })).actions).toEqual([]);
    expect((await call("list_notes", { entityType: "action", entityId: otherIds.action })).notes).toEqual([]);
    expect((await call("day_list", { date: "2031-03-11" })).rows.map((r: any) => r.title)).not.toContain(`Action ${OTHER_MARKER}`);
  });

  it("a note of another account's on the person's own action doesn't come back", async () => {
    const notes = (await call("list_notes", { entityType: "action", entityId: ids.action })).notes;
    expect(notes).toHaveLength(1);
  });

  it("and the same tools, called for the other account, return its own", async () => {
    expect((await call("list_goals", {}, other)).goals.map((g: any) => g.title)).toEqual([`Goal ${OTHER_MARKER}`]);
    expect((await call("list_journals", {}, other)).journals).toHaveLength(1);
    expect(JSON.stringify(await call("list_goals", {}, other))).not.toContain("Launch the garden stall");
  });
});

describe("no tool's output holds a marker (AC-11, AC-13, AC-14)", () => {
  it("every tool, serialized, lacks the Reflect marker and the shared marker", async () => {
    const outputs = [];
    for (const [name, args] of everyToolCall()) outputs.push([name, JSON.stringify(await call(name, args))] as const);
    // Tools with no argument, called bare, and every list with the biggest limit.
    for (const t of READ_TOOLS) {
      const needsMore = (t.parameters.required as string[] | undefined)?.length || t.name === "list_actions";
      if (Object.keys((t.parameters.properties as object) ?? {}).includes("limit") && !needsMore) {
        outputs.push([t.name, JSON.stringify(await call(t.name, { limit: 100 }))] as const);
      }
    }
    expect(outputs.length).toBeGreaterThanOrEqual(17);
    for (const [name, text] of outputs) {
      expect(text, name).not.toContain(MARKER_REFLECT);
      expect(text, name).not.toContain(MARKER_SHARED);
      expect(text, name).not.toContain("Reflect");
    }
  });

  it("the shared journal's linked goal comes back without the journal", async () => {
    const text = JSON.stringify(await call("get_goal", { goalId: ids.goal }));
    expect(text).not.toContain(MARKER_SHARED);
  });
});

describe("journals are read through sight on every call (AC-15)", () => {
  it("a journal shared between two calls is gone from the second", async () => {
    const mine = await prisma.journal.create({
      data: { title: "Soon shared", accessList: { create: [{ userEmail: SEED_EMAIL }] }, entries: { create: [{ body: "Before it was shared." }] } },
    });
    const first = await call("get_journal_entries", { journalId: mine.id });
    expect(first.entries.map((e: any) => e.body)).toEqual(["Before it was shared."]);
    expect((await call("list_journals")).journals.map((j: any) => j.title)).toContain("Soon shared");

    await prisma.journalAccess.create({ data: { journalId: mine.id, userEmail: SEED_PARTNER_EMAIL } });
    expect(await call("get_journal_entries", { journalId: mine.id })).toEqual({ found: false });
    expect((await call("list_journals")).journals.map((j: any) => j.title)).not.toContain("Soon shared");
  });

  it("a journal that is not in sight answers like one that doesn't exist", async () => {
    const shared = await call("get_journal_entries", { journalId: ids.sharedJournal });
    const missing = await call("get_journal_entries", { journalId: "no-such-journal" });
    expect(shared).toEqual(missing);
  });

  it("an access row in another case or with spaces still counts as the person", async () => {
    const j = await prisma.journal.create({
      data: { title: "Typed oddly", accessList: { create: [{ userEmail: "  Founder@Assistant.TEST " }] }, entries: { create: [{ body: "Mixed case." }] } },
    });
    expect(await sight(prisma, me)).toContain(j.id);
    expect((await call("get_journal_entries", { journalId: j.id })).entries).toHaveLength(1);
  });

  it("two rows that differ only in case are one email, not a share", async () => {
    const j = await prisma.journal.create({
      data: { title: "Twice typed", accessList: { create: [{ userEmail: SEED_EMAIL }, { userEmail: SEED_EMAIL.toUpperCase() }] } },
    });
    expect(await sight(prisma, me)).toContain(j.id);
  });

  it("a person's email in another case on the account still finds their journals", async () => {
    expect(await sight(prisma, { id: me.id, email: "FOUNDER@assistant.test" })).toContain(ids.privateJournal);
  });

  it("archived journals and the default journal follow the same rule", async () => {
    const archived = await prisma.journal.create({
      data: { title: "Old and shared", isArchived: true, accessList: { create: [{ userEmail: SEED_EMAIL }, { userEmail: "someone@example.com" }] } },
    });
    const archivedOwn = await prisma.journal.create({ data: { title: "Old and mine", isArchived: true, accessList: { create: [{ userEmail: SEED_EMAIL }] } } });
    const titles = (await call("list_journals", { includeArchived: true })).journals.map((j: any) => j.title);
    expect(titles).toContain("Old and mine");
    expect(titles).not.toContain("Old and shared");
    expect((await call("list_journals")).journals.map((j: any) => j.title)).not.toContain("Old and mine");
    expect(await call("get_journal_entries", { journalId: archived.id })).toEqual({ found: false });
    expect(await sight(prisma, me)).toContain(archivedOwn.id);

    // The default journal, once shared, is out too.
    await prisma.journalAccess.create({ data: { journalId: ids.privateJournal, userEmail: "someone@example.com" } });
    expect(await sight(prisma, me)).not.toContain(ids.privateJournal);
  });

  // `User.email` is unique case-sensitively, so two rows written around `normalizeEmail` (or
  // before the `normalize_user_emails` migration) can differ only in case. Lower-casing must
  // not make them one person: sight's guard is defence in depth.
  it("another account whose email differs only in case never brings its journal into sight, nor sees the person's", async () => {
    const twin = await prisma.user.create({ data: { email: SEED_EMAIL.toUpperCase(), name: "Twin", password: "x" } });
    const twinUser = { id: twin.id, email: twin.email };
    const twinsOwn = await prisma.journal.create({
      data: { title: "Twin's own", accessList: { create: [{ userEmail: twin.email }] }, entries: { create: [{ body: "TWIN-TEXT" }] } },
    });
    // The twin shares a journal with the person, as `addJournalAccess` would (it stores the lower-cased address).
    const twinShared = await prisma.journal.create({
      data: { title: "Twin shared", accessList: { create: [{ userEmail: twin.email }, { userEmail: SEED_EMAIL }] }, entries: { create: [{ body: "TWIN-TEXT" }] } },
    });
    const mine = await sight(prisma, me);
    expect(mine).not.toContain(twinsOwn.id);
    expect(mine).not.toContain(twinShared.id);
    expect(mine).toContain(ids.privateJournal);
    expect(JSON.stringify(await call("list_journals", { includeArchived: true }))).not.toContain("Twin");
    expect(await call("get_journal_entries", { journalId: twinShared.id })).toEqual({ found: false });

    const theirs = await sight(prisma, twinUser);
    expect(theirs).toEqual([twinsOwn.id]);
    expect(await call("get_journal_entries", { journalId: ids.privateJournal }, twinUser)).toEqual({ found: false });
  });

  it("an account whose email isn't on a journal sees nothing of it", async () => {
    expect(await sight(prisma, other)).toEqual([otherIds.journal]);
  });
});

describe("bounds are refused with one error class", () => {
  const refused = async (name: string, args: unknown, code: string) => {
    const err = await call(name, args).then(
      () => null,
      (e) => e
    );
    expect(err, `${name} ${JSON.stringify(args)}`).toBeInstanceOf(ToolArgumentError);
    expect(err.code).toBe(code);
  };

  it("a range over 92 days, a bad key, a limit over 100", async () => {
    await refused("list_actions", { fromDate: "2031-01-01", toDate: "2031-04-04" }, "RANGE_TOO_LONG"); // 93 days apart
    await refused("list_session_records", { fromDate: "2031-01-01", toDate: "2032-01-01" }, "RANGE_TOO_LONG");
    await refused("get_journal_entries", { journalId: ids.privateJournal, fromDate: "2031-01-01", toDate: "2031-12-01" }, "RANGE_TOO_LONG");
    await refused("day_list", { date: "2031-02-30" }, "BAD_DATE_KEY");
    await refused("list_actions", { fromDate: "03/10/2031", toDate: "2031-03-11" }, "BAD_DATE_KEY");
    await refused("list_goals", { limit: 101 }, "LIMIT_TOO_LARGE");
    await refused("list_goals", { limit: 0 }, "BAD_ARGUMENT");
    await refused("list_goals", { surprise: 1 }, "BAD_ARGUMENT");
    await refused("get_goal", {}, "BAD_ARGUMENT");
    await refused("list_actions", {}, "BAD_ARGUMENT");
    await refused("list_actions", { fromDate: TODAY }, "BAD_ARGUMENT");
    await refused("list_notes", { entityType: "reflect", entityId: "x" }, "BAD_ARGUMENT");
  });

  it("exactly 92 days apart and a limit of 100 are allowed; no arguments at all is an empty object", async () => {
    await expect(call("list_actions", { fromDate: "2031-01-01", toDate: "2031-04-03" })).resolves.toBeTruthy();
    await expect(call("list_goals", { limit: 100 })).resolves.toBeTruthy();
    await expect(call("list_goals", undefined)).resolves.toBeTruthy();
  });

  it("a list is cut at its limit", async () => {
    expect((await call("list_actions", { projectId: ids.project, limit: 3 })).actions).toHaveLength(3);
  });
});

describe("what a tool returns is plain JSON", () => {
  it("no Date survives: every date is a YYYY-MM-DD key, and a long entry is cut at 2,000 characters", async () => {
    await prisma.journalEntry.create({ data: { journalId: ids.privateJournal, body: "x".repeat(5000) } });
    const out = await call("get_journal_entries", { journalId: ids.privateJournal });
    expect(out.entries.every((e: any) => /^\d{4}-\d{2}-\d{2}$/.test(e.createdAt))).toBe(true);
    expect(Math.max(...out.entries.map((e: any) => e.body.length))).toBe(2000);
    expect(JSON.parse(JSON.stringify(out))).toEqual(out);
  });
});

describe("the context header (AC-16)", () => {
  it("names the screen and today, and carries the person's own item's details", async () => {
    const h = await buildContextHeader(prisma, me, { screen: "action", itemId: ids.action, todayKey: TODAY });
    expect(h.text).toContain(TODAY);
    expect(h.text).toContain("action");
    const item = JSON.parse(h.itemJson!);
    expect(item).toMatchObject({ kind: "action", title: "Buy timber", date: "2031-03-11", project: { title: "Build the stand" }, definitionOfDone: "A folding stand that fits the car." });
    expect(h.text).toContain("Buy timber");
    expect(h.screenText).not.toContain("Buy timber");

    const g = await buildContextHeader(prisma, me, { screen: "goal", itemId: ids.goal, todayKey: TODAY });
    expect(JSON.parse(g.itemJson!)).toMatchObject({ kind: "goal", title: "Launch the garden stall", startDate: TODAY, definitionOfDone: expect.stringContaining("sold out") });
    const p = await buildContextHeader(prisma, me, { screen: "project", itemId: ids.project, todayKey: TODAY });
    expect(JSON.parse(p.itemJson!)).toMatchObject({ kind: "project", title: "Build the stand", goal: { title: "Launch the garden stall" } });
  });

  it("is the same JSON for the same item, and a different one once the item changes", async () => {
    const a = await buildContextHeader(prisma, me, { screen: "action", itemId: ids.action, todayKey: TODAY });
    const b = await buildContextHeader(prisma, me, { screen: "action", itemId: ids.action, todayKey: "2031-03-12" });
    expect(a.itemJson).toBe(b.itemJson);
    await prisma.action.update({ where: { id: ids.action }, data: { title: "Buy more timber" } });
    const c = await buildContextHeader(prisma, me, { screen: "action", itemId: ids.action, todayKey: TODAY });
    expect(c.itemJson).not.toBe(a.itemJson);
  });

  it("names the screen only for another account's item, a missing one, or a screen with no item", async () => {
    for (const input of [
      { screen: "action", itemId: otherIds.action },
      { screen: "goal", itemId: "no-such-goal" },
      { screen: "goals", itemId: ids.goal },
      { screen: "journal", itemId: ids.sharedJournal },
      { screen: "action" },
    ]) {
      const h = await buildContextHeader(prisma, me, { ...input, todayKey: TODAY });
      expect(h.itemJson, JSON.stringify(input)).toBeNull();
      expect(h.text).toBe(h.screenText);
      expect(h.text).not.toContain(OTHER_MARKER);
    }
  });

  it("a screen outside the list reads as other, and the keys are PD-16's fifteen", async () => {
    expect(SCREEN_KEYS).toHaveLength(15);
    const h = await buildContextHeader(prisma, me, { screen: "/tools/reflect/past/abc", todayKey: TODAY });
    expect(h.text).toContain('"other"');
    expect(h.text).not.toContain("reflect");
  });

  it("refuses a bad today key", async () => {
    await expect(buildContextHeader(prisma, me, { screen: "today", todayKey: "yesterday" })).rejects.toThrow("YYYY-MM-DD");
  });
});
