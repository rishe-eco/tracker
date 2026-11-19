import { listSkillProbes, probeReadinessFor } from "../../services/skills/probes";
import { attachCrossedPending } from "../../services/rhythm/crossing";

export const typeResolvers = {
  Note: {
    createdAt: (parent: any) => new Date(parent.createdAt).toISOString(),
    updatedAt: (parent: any) => new Date(parent.updatedAt).toISOString(),
  },

  DayState: {
    afterDayCompletedAt: (parent: any) =>
      parent.afterDayCompletedAt != null ? new Date(parent.afterDayCompletedAt).toISOString() : null,
    actionGatheringCompletedAt: (parent: any) =>
      parent.actionGatheringCompletedAt != null
        ? new Date(parent.actionGatheringCompletedAt).toISOString()
        : null,
    preDayCompletedAt: (parent: any) =>
      parent.preDayCompletedAt != null
        ? new Date(parent.preDayCompletedAt).toISOString()
        : null,
  },

  ActionWithOverlap: {
    action: (parent: any) => parent.action,
    overlapIds: (parent: any) => parent.overlapIds ?? [],
  },

  Action: {
    tbd: (parent: any) =>
      parent.tbd != null ? new Date(parent.tbd).toISOString() : null,
    forDate: (parent: any) =>
      parent.forDate != null ? new Date(parent.forDate).toISOString().slice(0, 10) : null,
    createdAt: (parent: any) =>
      parent.createdAt != null ? new Date(parent.createdAt).toISOString() : null,
    tags: async (parent: any, _: any, ctx: any) => {
      if (parent.tags != null) return parent.tags;
      const withTags = await ctx.prisma.action.findUnique({ where: { id: parent.id }, select: { tags: true } });
      return withTags?.tags ?? [];
    },
    // AC-75: set already when a query batches it (projects, Focus); falls
    // back to one query per row for a caller that doesn't (e.g. `action(id)`).
    crossedPending: async (parent: any, _: any, ctx: any) => {
      if (parent.crossedPending != null) return parent.crossedPending;
      const holder: { id: string; done: boolean; crossedPending?: boolean } = {
        id: parent.id,
        done: Boolean(parent.done),
      };
      await attachCrossedPending(ctx.prisma, [holder]);
      return holder.crossedPending ?? false;
    },
  },

  Project: {
    startDate: (parent: any) => {
      const actionDates = (parent.actions ?? []).map((a: any) => a.tbd).filter(Boolean);
      const intervalStarts = (parent.intervals ?? [])
        .filter((i: any) => i.status === "active")
        .map((i: any) => i.createdAt)
        .filter(Boolean);
      const allDates = [...actionDates, ...intervalStarts];
      if (!allDates.length) return null;
      return new Date(
        Math.min(...allDates.map((d: any) => new Date(d).getTime()))
      ).toISOString();
    },
    endDate: (parent: any) => {
      const today = new Date();
      today.setUTCHours(0, 0, 0, 0);
      // Exclude ignored actions: incomplete with a past tbd date
      const relevantActionDates = (parent.actions ?? [])
        .filter((a: any) => a.tbd && (a.done || new Date(a.tbd) >= today))
        .map((a: any) => a.tbd);
      const intervalEnds = (parent.intervals ?? [])
        .filter((i: any) => i.status === "active" && i.endTime)
        .map((i: any) => i.endTime);
      const allDates = [...relevantActionDates, ...intervalEnds];
      if (!allDates.length) return null;
      return new Date(
        Math.max(...allDates.map((d: any) => new Date(d).getTime()))
      ).toISOString();
    },
    actions: async (parent: any, _: any, ctx: any) => {
      if (parent.actions != null) return parent.actions;
      const actions = await ctx.prisma.action.findMany({
        where: { projectId: parent.id },
      });
      return actions ?? [];
    },
    milestone: (parent: any, _: any, ctx: any) =>
      parent.milestoneId
        ? parent.milestone ??
          ctx.prisma.milestone.findUnique({
            where: { id: parent.milestoneId },
          })
        : null,
    intervals: async (parent: any, _: any, ctx: any) => {
      if (parent.intervals != null) return parent.intervals;
      return ctx.prisma.interval.findMany({
        where: { projectId: parent.id },
        include: { steps: { orderBy: { order: "asc" } } },
      });
    },
    tags: async (parent: any, _: any, ctx: any) => {
      if (parent.tags != null) return parent.tags;
      const withTags = await ctx.prisma.project.findUnique({ where: { id: parent.id }, select: { tags: true } });
      return withTags?.tags ?? [];
    },
  },

  Goal: {
    startDate: (parent: any) => {
      const allDates: number[] = [];
      const collectProject = (p: any) => {
        for (const a of p.actions ?? []) {
          if (a.tbd) allDates.push(new Date(a.tbd).getTime());
        }
        for (const i of p.intervals ?? []) {
          if (i.status === "active" && i.createdAt) allDates.push(new Date(i.createdAt).getTime());
        }
      };
      for (const p of parent.projects ?? []) collectProject(p);
      for (const m of parent.milestones ?? []) {
        for (const p of m.projects ?? []) collectProject(p);
      }
      for (const i of parent.intervals ?? []) {
        if (i.status === "active" && i.createdAt) allDates.push(new Date(i.createdAt).getTime());
      }
      if (!allDates.length) return null;
      return new Date(Math.min(...allDates)).toISOString();
    },
    endDate: (parent: any) => {
      const today = new Date();
      today.setUTCHours(0, 0, 0, 0);
      const allDates: number[] = [];
      const collectProject = (p: any) => {
        for (const a of p.actions ?? []) {
          if (a.tbd && (a.done || new Date(a.tbd) >= today)) {
            allDates.push(new Date(a.tbd).getTime());
          }
        }
        for (const i of p.intervals ?? []) {
          if (i.status === "active" && i.endTime) allDates.push(new Date(i.endTime).getTime());
        }
      };
      for (const p of parent.projects ?? []) collectProject(p);
      for (const m of parent.milestones ?? []) {
        for (const p of m.projects ?? []) collectProject(p);
      }
      for (const i of parent.intervals ?? []) {
        if (i.status === "active" && i.endTime) allDates.push(new Date(i.endTime).getTime());
      }
      if (!allDates.length) return null;
      return new Date(Math.max(...allDates)).toISOString();
    },
    intervals: async (parent: any, _: any, ctx: any) => {
      if (parent.intervals != null) return parent.intervals;
      return ctx.prisma.interval.findMany({
        where: { goalId: parent.id },
        include: { steps: { orderBy: { order: "asc" } } },
      });
    },
    childGoals: async (parent: any, _: any, ctx: any) => {
      if (parent.childGoals != null) return parent.childGoals;
      return ctx.prisma.goal.findMany({
        where: { parentGoalId: parent.id },
        orderBy: { createdAt: "asc" },
      });
    },
    parentGoal: async (parent: any, _: any, ctx: any) => {
      if (parent.parentGoalId == null) return null;
      if (parent.parentGoal != null) return parent.parentGoal;
      return ctx.prisma.goal.findUnique({ where: { id: parent.parentGoalId } });
    },
    parentMilestone: async (parent: any, _: any, ctx: any) => {
      if (parent.parentMilestoneId == null) return null;
      if (parent.parentMilestone != null) return parent.parentMilestone;
      return ctx.prisma.milestone.findUnique({ where: { id: parent.parentMilestoneId } });
    },
    dodFlaggedDimensions: (parent: any) => {
      if (parent.dodFlaggedDimensions == null || parent.dodFlaggedDimensions === "") return [];
      try {
        const arr = JSON.parse(parent.dodFlaggedDimensions);
        return Array.isArray(arr) ? arr : [];
      } catch {
        return [];
      }
    },
  },

  Milestone: {
    // A Project under a milestone has goalId = null (Convention 3, xor), so its
    // goal is only reachable here. Without this the non-null field errored.
    goal: async (parent: any, _: any, ctx: any) =>
      parent.goal ?? ctx.prisma.goal.findUnique({ where: { id: parent.goalId } }),
    childGoals: async (parent: any, _: any, ctx: any) => {
      if (parent.childGoals != null) return parent.childGoals;
      return ctx.prisma.goal.findMany({
        where: { parentMilestoneId: parent.id },
        orderBy: { createdAt: "asc" },
      });
    },
    predictionDate: (parent: any) =>
      parent.predictionDate != null
        ? new Date(parent.predictionDate).toISOString()
        : null,
    intervals: async (parent: any, _: any, ctx: any) => {
      if (parent.intervals != null) return parent.intervals;
      return ctx.prisma.interval.findMany({
        where: { milestoneId: parent.id },
        include: { steps: { orderBy: { order: "asc" } } },
      });
    },
  },

  Interval: {
    estimatedTimeMinutes: (parent: any) => parent.estimatedTimeMinutes ?? 0,
    endTime: (parent: any) =>
      parent.endTime != null ? new Date(parent.endTime).toISOString() : null,
    customRepeatDates: (parent: any) => {
      if (parent.customRepeatDates == null || parent.customRepeatDates === "") return [];
      try {
        const arr = JSON.parse(parent.customRepeatDates);
        return Array.isArray(arr) ? arr : [];
      } catch {
        return [];
      }
    },
    createdAt: (parent: any) => new Date(parent.createdAt).toISOString(),
    updatedAt: (parent: any) => new Date(parent.updatedAt).toISOString(),
    goal: (parent: any, _: any, ctx: any) =>
      parent.goalId
        ? parent.goal ?? ctx.prisma.goal.findUnique({ where: { id: parent.goalId } })
        : null,
    milestone: (parent: any, _: any, ctx: any) =>
      parent.milestoneId
        ? parent.milestone ??
          ctx.prisma.milestone.findUnique({ where: { id: parent.milestoneId } })
        : null,
    project: (parent: any, _: any, ctx: any) =>
      parent.projectId
        ? parent.project ??
          ctx.prisma.project.findUnique({ where: { id: parent.projectId } })
        : null,
    tags: async (parent: any, _: any, ctx: any) => {
      if (parent.tags != null) return parent.tags;
      const withTags = await ctx.prisma.interval.findUnique({ where: { id: parent.id }, select: { tags: true } });
      return withTags?.tags ?? [];
    },
  },

  IntervalStep: {
    createdAt: (parent: any) => new Date(parent.createdAt).toISOString(),
  },

  Routine: {
    estimatedTimeMinutes: (parent: any) => parent.estimatedTimeMinutes ?? 0,
    endTime: (parent: any) =>
      parent.endTime != null ? new Date(parent.endTime).toISOString() : null,
    timeOfDayBlocks: (parent: any) => {
      if (parent.timeOfDayBlocks == null || parent.timeOfDayBlocks === "") return [];
      try {
        const arr = JSON.parse(parent.timeOfDayBlocks);
        return Array.isArray(arr) ? arr : [];
      } catch {
        return [];
      }
    },
    createdAt: (parent: any) => new Date(parent.createdAt).toISOString(),
    updatedAt: (parent: any) => new Date(parent.updatedAt).toISOString(),
    tags: async (parent: any, _: any, ctx: any) => {
      if (parent.tags != null) return parent.tags;
      const withTags = await ctx.prisma.routine.findUnique({ where: { id: parent.id }, select: { tags: true } });
      return withTags?.tags ?? [];
    },
  },

  RoutineStep: {
    createdAt: (parent: any) => new Date(parent.createdAt).toISOString(),
  },

  Journal: {
    isDefault: (parent: any, _: any, ctx: any) => parent.defaultForUserId === ctx.user?.id,
    entryCount: (parent: any) => parent._count?.entries ?? parent.entries?.length ?? 0,
    entries: (parent: any) => parent.entries ?? [],
    accessList: (parent: any) => parent.accessList ?? [],
    linkedGoal: (parent: any) => parent.goal ?? null,
    linkedProject: (parent: any) => parent.project ?? null,
    createdAt: (parent: any) => new Date(parent.createdAt).toISOString(),
    updatedAt: (parent: any) => new Date(parent.updatedAt).toISOString(),
  },

  JournalEntry: {
    createdAt: (parent: any) => new Date(parent.createdAt).toISOString(),
    updatedAt: (parent: any) => new Date(parent.updatedAt).toISOString(),
  },

  JournalAccess: {
    addedAt: (parent: any) => new Date(parent.addedAt).toISOString(),
  },

  ApiToken: {
    createdAt: (parent: any) => new Date(parent.createdAt).toISOString(),
    lastUsedAt: (parent: any) =>
      parent.lastUsedAt != null ? new Date(parent.lastUsedAt).toISOString() : null,
    expiresAt: (parent: any) =>
      parent.expiresAt != null ? new Date(parent.expiresAt).toISOString() : null,
    revokedAt: (parent: any) =>
      parent.revokedAt != null ? new Date(parent.revokedAt).toISOString() : null,
  },

  Tag: {
    createdAt: (parent: any) => new Date(parent.createdAt).toISOString(),
    usageCount: async (parent: any, _: any, ctx: any) => {
      if (parent._count != null) {
        const c = parent._count;
        return (c.projects ?? 0) + (c.intervals ?? 0) + (c.routines ?? 0) + (c.actions ?? 0) + (c.timeThemes ?? 0);
      }
      const withCount = await ctx.prisma.tag.findUnique({
        where: { id: parent.id },
        select: { _count: { select: { projects: true, intervals: true, routines: true, actions: true, timeThemes: true } } },
      });
      const c = withCount?._count ?? {};
      return (c.projects ?? 0) + (c.intervals ?? 0) + (c.routines ?? 0) + (c.actions ?? 0) + (c.timeThemes ?? 0);
    },
  },

  TimeTheme: {
    endTime: (parent: any) =>
      parent.endTime != null ? new Date(parent.endTime).toISOString() : null,
    customRepeatDates: (parent: any) => {
      if (parent.customRepeatDates == null || parent.customRepeatDates === "") return [];
      try {
        const arr = JSON.parse(parent.customRepeatDates);
        return Array.isArray(arr) ? arr : [];
      } catch {
        return [];
      }
    },
    createdAt: (parent: any) => new Date(parent.createdAt).toISOString(),
    updatedAt: (parent: any) => new Date(parent.updatedAt).toISOString(),
    tags: async (parent: any, _: any, ctx: any) => {
      if (parent.tags != null) return parent.tags;
      const withTags = await ctx.prisma.timeTheme.findUnique({ where: { id: parent.id }, select: { tags: true } });
      return withTags?.tags ?? [];
    },
  },

  FocusPeriod: {
    startDate: (parent: any) => new Date(parent.startDate).toISOString().slice(0, 10),
    endDate: (parent: any) => new Date(parent.endDate).toISOString().slice(0, 10),
    lookbackSeenAt: (parent: any) =>
      parent.lookbackSeenAt != null ? new Date(parent.lookbackSeenAt).toISOString() : null,
    // In the order they were added. Loads what the card needs (actions, goal,
    // milestone and its goal) so the Project resolvers use it as loaded.
    projects: async (parent: any, _: any, ctx: any) => {
      const links = await ctx.prisma.focusPeriodProject.findMany({
        where: { focusPeriodId: parent.id },
        orderBy: [{ addedAt: "asc" }, { projectId: "asc" }],
        include: {
          project: {
            include: { actions: true, goal: true, milestone: { include: { goal: true } } },
          },
        },
      });
      const projects = links.map((l: any) => l.project);
      // AC-75: one query for every project's actions in this period, not one
      // per row — Focus's own line beside its progress.
      await attachCrossedPending(ctx.prisma, projects.flatMap((p: any) => p.actions ?? []));
      return projects;
    },
  },

  FocusPeriodRange: {
    startDate: (parent: any) => new Date(parent.startDate).toISOString().slice(0, 10),
    endDate: (parent: any) => new Date(parent.endDate).toISOString().slice(0, 10),
  },

  User: {
    intervals: async (parent: any, _: any, ctx: any) => {
      if (parent.intervals != null) return parent.intervals;
      return ctx.prisma.interval.findMany({
        where: { userId: parent.id },
        include: { steps: { orderBy: { order: "asc" } } },
      });
    },
    routines: async (parent: any, _: any, ctx: any) => {
      if (parent.routines != null) return parent.routines;
      return ctx.prisma.routine.findMany({
        where: { userId: parent.id },
        include: { steps: { orderBy: { order: "asc" } } },
      });
    },
  },

  SkillOverview: {
    lastAttemptAt: (parent: any) =>
      parent.lastAttemptAt != null ? new Date(parent.lastAttemptAt).toISOString() : null,
  },

  SkillModule: {
    masteredAt: (parent: any) =>
      parent.masteredAt != null ? new Date(parent.masteredAt).toISOString() : null,
    nextReviewAt: (parent: any) =>
      parent.nextReviewAt != null ? new Date(parent.nextReviewAt).toISOString() : null,
  },

  ClarityModule: {
    masteredAt: (parent: any) =>
      parent.masteredAt != null ? new Date(parent.masteredAt).toISOString() : null,
    nextReviewAt: (parent: any) =>
      parent.nextReviewAt != null ? new Date(parent.nextReviewAt).toISOString() : null,
  },

  ClarityCriterionMean: {
    // Rounded at the edge rather than in the service: the service keeps full
    // precision for trend maths, and two decimals is all a six-line chart shows.
    mean: (parent: any) => (parent.mean == null ? null : Math.round(parent.mean * 100) / 100),
  },

  DecompositionModule: {
    masteredAt: (parent: any) =>
      parent.masteredAt != null ? new Date(parent.masteredAt).toISOString() : null,
    nextReviewAt: (parent: any) =>
      parent.nextReviewAt != null ? new Date(parent.nextReviewAt).toISOString() : null,
  },

  DecompositionCriterionMean: {
    mean: (parent: any) => (parent.mean == null ? null : Math.round(parent.mean * 100) / 100),
  },

  VerificationModule: {
    masteredAt: (parent: any) =>
      parent.masteredAt != null ? new Date(parent.masteredAt).toISOString() : null,
    nextReviewAt: (parent: any) =>
      parent.nextReviewAt != null ? new Date(parent.nextReviewAt).toISOString() : null,
  },

  VerificationCriterionMean: {
    mean: (parent: any) => (parent.mean == null ? null : Math.round(parent.mean * 100) / 100),
  },

  VerificationProgress: {
    probes: (_parent: any, __: any, ctx: any) => listSkillProbes(ctx.prisma, ctx.user.id, "verification", ctx.locale),
    probeReady: () => probeReadinessFor("verification").ready,
    probeBlockers: () => probeReadinessFor("verification").blockers,
  },

  DelegationModule: {
    masteredAt: (parent: any) =>
      parent.masteredAt != null ? new Date(parent.masteredAt).toISOString() : null,
    nextReviewAt: (parent: any) =>
      parent.nextReviewAt != null ? new Date(parent.nextReviewAt).toISOString() : null,
  },

  DelegationCriterionMean: {
    mean: (parent: any) => (parent.mean == null ? null : Math.round(parent.mean * 100) / 100),
  },

  DelegationProgress: {
    probes: (_parent: any, __: any, ctx: any) => listSkillProbes(ctx.prisma, ctx.user.id, "delegation", ctx.locale),
    probeReady: () => probeReadinessFor("delegation").ready,
    probeBlockers: () => probeReadinessFor("delegation").blockers,
  },

  MonitoringModule: {
    masteredAt: (parent: any) =>
      parent.masteredAt != null ? new Date(parent.masteredAt).toISOString() : null,
    nextReviewAt: (parent: any) =>
      parent.nextReviewAt != null ? new Date(parent.nextReviewAt).toISOString() : null,
  },

  MonitoringCriterionMean: {
    mean: (parent: any) => (parent.mean == null ? null : Math.round(parent.mean * 100) / 100),
  },

  MonitoringProgress: {
    probes: (_parent: any, __: any, ctx: any) => listSkillProbes(ctx.prisma, ctx.user.id, "monitoring", ctx.locale),
    probeReady: () => probeReadinessFor("monitoring").ready,
    probeBlockers: () => probeReadinessFor("monitoring").blockers,
  },

  SkillPlannedSession: {
    tbd: (parent: any) => new Date(parent.tbd).toISOString(),
  },

  SkillProgress: {
    // A median over an even number of items is fractional; the field is Int, and
    // sub-millisecond precision means nothing here anyway.
    medianTimeToFirstCheckMs: (parent: any) =>
      parent.medianTimeToFirstCheckMs != null ? Math.round(parent.medianTimeToFirstCheckMs) : null,
    probes: (_parent: any, __: any, ctx: any) => listSkillProbes(ctx.prisma, ctx.user.id, "evidence", ctx.locale),
  },

  ClarityProgress: {
    probes: (_parent: any, __: any, ctx: any) => listSkillProbes(ctx.prisma, ctx.user.id, "clarity", ctx.locale),
    probeReady: () => probeReadinessFor("clarity").ready,
    probeBlockers: () => probeReadinessFor("clarity").blockers,
  },

  DecompositionProgress: {
    probes: (_parent: any, __: any, ctx: any) => listSkillProbes(ctx.prisma, ctx.user.id, "decomposition", ctx.locale),
    probeReady: () => probeReadinessFor("decomposition").ready,
    probeBlockers: () => probeReadinessFor("decomposition").blockers,
  },

  SkillProbeEntry: {
    scheduledFor: (parent: any) => (parent.scheduledFor != null ? new Date(parent.scheduledFor).toISOString() : null),
    startedAt: (parent: any) => (parent.startedAt != null ? new Date(parent.startedAt).toISOString() : null),
    completedAt: (parent: any) => (parent.completedAt != null ? new Date(parent.completedAt).toISOString() : null),
  },

  SkillProbeDue: {
    scheduledFor: (parent: any) => (parent.scheduledFor != null ? new Date(parent.scheduledFor).toISOString() : null),
  },

  SkillProbeCompleteResult: {
    completedAt: (parent: any) => new Date(parent.completedAt).toISOString(),
  },

  /**
   * Dates as ISO strings, per the convention the rest of this file follows.
   *
   * Not cosmetic. A Prisma `Date` handed to a GraphQL `String` field serializes
   * as epoch milliseconds — "1785738600000" — and `new Date` of that string is
   * an Invalid Date, so the history view rendered a column of "Invalid Date"
   * while every type checked and every test passed.
   */
  FnLoopSitting: {
    createdAt: (parent: any) => new Date(parent.createdAt).toISOString(),
    completedAt: (parent: any) =>
      parent.completedAt != null ? new Date(parent.completedAt).toISOString() : null,
  },

  /**
   * Reflect's enums are stored lowercase (the schema's comments); mapping the
   * values here means resolvers and services only ever see the stored form, and
   * a bad value is refused by the schema with no message of ours.
   */
  ReflectStep: { PRECHECK: "precheck", STORY: "story", FEELINGS: "feelings", REALITY: "reality", CLOSE: "close" },
  ReflectAfterAnswer: { DIFFERENTLY: "differently", SAME: "same", MORE_CAUGHT_UP: "more_caught_up" },
  ReflectWordSource: { PALETTE: "palette", OWN: "own" },
  ReflectMet: { MET: "met", UNMET: "unmet", NOT_SURE: "not_sure" },
  ReflectPrecheckWhen: { DAYS: "days", WEEKS: "weeks", LONGER: "longer" },
  ReflectPrecheckBefore: { YES: "yes", NO: "no" },

  ReflectEntry: {
    createdAt: (parent: any) => new Date(parent.createdAt).toISOString(),
    moments: async (parent: any, _: any, ctx: any) =>
      parent.moments != null
        ? [...parent.moments].sort((a: any, b: any) => a.position - b.position)
        : ctx.prisma.reflectMoment.findMany({ where: { entryId: parent.id }, orderBy: { position: "asc" } }),
    readings: async (parent: any, _: any, ctx: any) =>
      parent.readings != null
        ? [...parent.readings].sort((a: any, b: any) => a.position - b.position)
        : ctx.prisma.reflectReading.findMany({ where: { entryId: parent.id }, orderBy: { position: "asc" } }),
  },
  ReflectPastEntry: {
    createdAt: (parent: any) => new Date(parent.createdAt).toISOString(),
    moments: async (parent: any) => [...parent.moments].sort((a: any, b: any) => a.position - b.position),
    readings: async (parent: any) => [...parent.readings].sort((a: any, b: any) => a.position - b.position),
  },
  ReflectOpenEntry: {
    createdAt: (parent: any) => new Date(parent.createdAt).toISOString(),
  },
  ReflectPastRow: {
    createdAt: (parent: any) => new Date(parent.createdAt).toISOString(),
  },
};
