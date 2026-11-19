/** The look-back's view, as `startSession` and `rhythmSession` return it (SR4). No totals anywhere (§6.5). */
export type SessionStep = "lookBack" | "lookAhead" | "finish";
export type SessionAnswer = "happened" | "partly" | "didntHappen" | "noLongerMatters";
export type SessionFollowUp = "moved" | "setAside" | "letGo";
export type SessionGapChoice = "notTracked" | "fillIn";

export type SessionItem = {
  answer: SessionAnswer | null;
  followUp: SessionFollowUp | null;
  prefilled: boolean;
  crossed: boolean;
  action: {
    id: string;
    title: string;
    tbd: string | null;
    forDate: string | null;
    startTimeOfDay: string | null;
  };
};

export type SessionDay = { dateKey: string; items: SessionItem[] };

export type SessionView = {
  id: string;
  dateKey: string;
  step: SessionStep;
  lookBackFromKey: string;
  lookBackToKey: string;
  gap: { fromKey: string; toKey: string } | null;
  gapChoice: SessionGapChoice | null;
  lookBackStartedAt: string | null;
  lookBackFinishedAt: string | null;
  days: SessionDay[];
};

/** A row is answered when it holds a stored answer; a pre-filled "happened" is not one. */
export function isAnswered(item: SessionItem): boolean {
  return item.answer !== null && !item.prefilled;
}

/** The look-ahead, as `rhythmLookAhead` returns it (SR5). Lists are actions and nothing else: no totals (§6.5). */
export type LookAheadAction = {
  id: string;
  title: string;
  startTimeOfDay: string | null;
  estimatedTimeMinutes?: number | null;
  isGathered?: boolean | null;
  sourceType?: string | null;
  actionFate?: string | null;
  reviewSetting?: string | null;
  project?: { id: string; title: string } | null;
};

export type LookAheadItem = { action: LookAheadAction; crossed: boolean; overlaps: boolean };
export type LookAheadDay = { dateKey: string; items: LookAheadItem[] };
export type LookAheadBlock = "fromBefore" | "fromGap";

export type LookAheadView = {
  sessionId: string;
  nextDateKey: string;
  days: LookAheadDay[];
  noDate: LookAheadAction[];
  /** Null when the block is not on offer; [] when on offer and empty. */
  fromBefore: LookAheadAction[] | null;
  fromGap: LookAheadAction[] | null;
  whenTime: string | null;
  place: string | null;
};

export type SessionCall = (args: { query: string; variables: Record<string, unknown> }) => Promise<any>;
