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
