import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { ANSWER_ITEM, SET_DONT_ASK, UPDATE_ACTION } from "~/api/queries";
import { Input } from "~/components/ui/input";
import NotSavedLine from "~/components/rhythm/NotSavedLine";
import { useRetryableSave } from "~/utils/useRetryableSave";
import { parseDateOnly, toLocalDateString } from "~/utils/dateUtils";
import { useAppDate } from "~/i18n/useAppDate";
import { cn } from "~/lib/utils";
import { isAnswered, type SessionAnswer, type SessionFollowUp, type SessionItem } from "./types";

const ANSWERS: SessionAnswer[] = ["happened", "partly", "didntHappen", "noLongerMatters"];
const FOLLOW_UP_BUTTONS: Array<{ followUp: SessionFollowUp; key: string }> = [
  { followUp: "setAside", key: "setAside" },
  { followUp: "letGo", key: "letGo" },
];

type Call = (args: { query: string; variables: Record<string, unknown> }) => Promise<any>;

type Props = {
  item: SessionItem;
  dateKey: string;
  sessionId: string;
  todayKey: string;
  /** Today to the day before the pre-filled next date (AC-65). */
  chipKeys: string[];
  call: Call;
  /** Whether the row is opened out of its one-line answer. */
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** A save landed: read the session again. Resolves once the view is current. */
  onChanged: () => Promise<void>;
  /** "Don't ask" saved: the page dims this row and shows the undo toast. */
  onDontAsked: () => void;
  dimmed: boolean;
};

type Local = { answer: SessionAnswer; followUp: SessionFollowUp | null; moveToKey: string | null };

/**
 * One look-back row (build plan §5 SR6, plates 5 and 6). Unanswered rows show
 * four equal answers, none selected (W15); an answered row folds to its
 * answer and opens again on a tap; "no longer matters" is a dimmed line with
 * "change" (W16). What the person tapped stays shown while its save is out or
 * has failed, with the row's own "Not saved." under it (W29).
 */
export default function LookBackRow({
  item,
  dateKey,
  sessionId,
  todayKey,
  chipKeys,
  call,
  open,
  onOpenChange,
  onChanged,
  onDontAsked,
  dimmed,
}: Props) {
  const { t, i18n } = useTranslation();
  const { fmt } = useAppDate();
  const { save, failed } = useRetryableSave<any>();
  const [local, setLocal] = useState<Local | null>(null);
  const [movePickerOpen, setMovePickerOpen] = useState(false);
  const savedTime = item.action.startTimeOfDay ?? "";
  const [time, setTime] = useState(savedTime);
  const retry = useRef<(() => Promise<void>) | null>(null);
  const isRtl = i18n.dir?.() === "rtl";
  const Chevron = isRtl ? ChevronLeft : ChevronRight;

  const answered = isAnswered(item);
  const answer: SessionAnswer | null = local ? local.answer : item.answer;
  const followUp: SessionFollowUp | null = local ? local.followUp : item.followUp;
  // The prefilled "happened" is shown, but is not a selection (W15).
  const selected = local ? local.answer : answered ? item.answer : null;
  // The moved day is the action's planned day (the view has no field for it); a wire date, read through dateUtils (convention 7e).
  const plannedDay = item.action.tbd ?? item.action.forDate;
  const movedTo = local?.moveToKey ?? (item.followUp === "moved" && plannedDay ? toLocalDateString(parseDateOnly(plannedDay)) : null);
  const title = item.action.title;

  const answerLabel = (a: SessionAnswer) => t(`rhythm.session.answer.${a}`);
  const chipLabel = (key: string) => fmt(parseDateOnly(key), "weekdayShortDay");

  /** Store an answer, with its follow-up. The run is kept so Try again repeats it exactly. */
  const run = async (next: Local) => {
    retry.current = () => run(next);
    setLocal(next);
    // partly and didn't happen stay open for their follow-ups, even if this save fails.
    if (next.answer === "partly" || next.answer === "didntHappen") onOpenChange(true);
    const res = await save(() =>
      call({
        query: ANSWER_ITEM,
        variables: {
          sessionId,
          actionId: item.action.id,
          dateKey,
          answer: next.answer,
          followUp: next.followUp,
          moveToKey: next.followUp === "moved" ? next.moveToKey : null,
          todayKey,
        },
      })
    );
    if (res === null) return;
    // happened and no longer matters have no follow-up, so the row folds (W16, plate 5).
    if (next.answer === "happened" || next.answer === "noLongerMatters") onOpenChange(false);
    await onChanged();
    setLocal(null);
  };

  const dontAsk = async () => {
    retry.current = dontAsk;
    const res = await save(() =>
      call({ query: SET_DONT_ASK, variables: { sessionId, actionId: item.action.id, on: true, todayKey } })
    );
    if (res !== null) onDontAsked();
  };

  /** The moved day's time (feedback item 6): sent once, on Enter or leaving the field. */
  const commitTime = async (next: string) => {
    if (next === savedTime) return;
    retry.current = () => commitTime(next);
    const res = await save(() =>
      call({ query: UPDATE_ACTION, variables: { id: item.action.id, startTimeOfDay: next === "" ? null : next } })
    );
    if (res !== null) await onChanged();
  };

  const moveTime = movedTo ? (
    <div className="space-y-1">
      <p className="text-xs font-medium text-muted-foreground">{t("rhythm.session.lookAheadStep.time")}</p>
      <Input
        type="time"
        dir="ltr"
        className="min-h-11 max-w-40"
        aria-label={t("rhythm.session.lookAheadStep.timeLabel", { title })}
        value={time}
        onChange={(e) => setTime(e.target.value)}
        onBlur={() => commitTime(time)}
        onKeyDown={(e) => {
          if (e.key === "Enter") commitTime(time);
        }}
      />
    </div>
  ) : null;

  const notSaved = failed ? <NotSavedLine className="py-1.5" onRetry={() => retry.current?.()} /> : null;

  // "No longer matters": one dimmed line with change (W16).
  if (answer === "noLongerMatters" && !open) {
    return (
      <li data-testid="look-back-row" className="py-1">
        <div className="flex min-h-11 flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
          <span className="min-w-0 break-words">{title}</span>
          <span>{answerLabel("noLongerMatters")}</span>
          <span aria-hidden>·</span>
          <button
            type="button"
            className="inline-flex min-h-11 min-w-11 items-center justify-center font-medium underline hover:no-underline"
            onClick={() => onOpenChange(true)}
          >
            {t("rhythm.session.change")}
          </button>
        </div>
        {notSaved}
      </li>
    );
  }

  // An answered row, or a crossed one still pre-filled, folds to its answer.
  if (answer !== null && !open) {
    return (
      <li data-testid="look-back-row" className="py-1">
        <button
          type="button"
          aria-expanded={false}
          className="flex min-h-11 w-full items-center justify-between gap-3 rounded-md px-1 text-start text-sm hover:bg-muted"
          onClick={() => onOpenChange(true)}
        >
          <span className="min-w-0 break-words">{title}</span>
          <span className="flex shrink-0 items-center gap-1 text-muted-foreground">
            {answerLabel(answer)}
            <Chevron className="size-4" aria-hidden />
          </span>
        </button>
        {notSaved}
      </li>
    );
  }

  const showMoveChips = answer === "partly" || (answer === "didntHappen" && (movePickerOpen || followUp === "moved"));
  const unanswered = !answered && local === null;

  return (
    <li data-testid="look-back-row" className={cn("space-y-2 rounded-md border p-3", dimmed && "opacity-50")}>
      {answer !== null ? (
        <button
          type="button"
          aria-expanded
          className="flex min-h-11 w-full items-center justify-between gap-3 text-start text-sm font-medium"
          onClick={() => onOpenChange(false)}
        >
          <span className="min-w-0 break-words">{title}</span>
          <ChevronDown className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        </button>
      ) : (
        <p className="min-w-0 break-words text-sm font-medium">{title}</p>
      )}

      <div role="group" aria-label={title} className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {ANSWERS.map((a) => (
          <button
            key={a}
            type="button"
            aria-pressed={selected === a}
            disabled={dimmed}
            className={cn(
              "min-h-11 rounded-md border px-2 py-1 text-sm hover:bg-muted disabled:pointer-events-none",
              selected === a ? "border-primary bg-primary/10 font-medium" : "border-input",
              // A pre-filled "happened" reads as offered, not chosen.
              answer === a && selected !== a && "border-dashed"
            )}
            onClick={() => {
              if (selected === a) return;
              setMovePickerOpen(false);
              run({ answer: a, followUp: null, moveToKey: null });
            }}
          >
            {answerLabel(a)}
          </button>
        ))}
      </div>

      {answer === "partly" && (
        <div className="space-y-1">
          <p className="text-sm text-muted-foreground">{t("rhythm.session.followUp.placeRest")}</p>
          <DayChips keys={chipKeys} movedTo={movedTo} label={chipLabel} onPick={(k) => run({ answer: "partly", followUp: "moved", moveToKey: k })} />
          {moveTime}
        </div>
      )}

      {answer === "didntHappen" && (
        <div className="space-y-2">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              aria-pressed={showMoveChips}
              className={cn("min-h-11 rounded-md border px-3 text-sm hover:bg-muted", followUp === "moved" ? "border-primary bg-primary/10 font-medium" : "border-input")}
              onClick={() => setMovePickerOpen((v) => !v)}
            >
              {t("rhythm.session.followUp.moveAhead")}
            </button>
            {FOLLOW_UP_BUTTONS.map(({ followUp: f, key }) => (
              <button
                key={f}
                type="button"
                aria-pressed={followUp === f}
                className={cn("min-h-11 rounded-md border px-3 text-sm hover:bg-muted", followUp === f ? "border-primary bg-primary/10 font-medium" : "border-input")}
                onClick={() => {
                  if (followUp === f) return;
                  setMovePickerOpen(false);
                  run({ answer: "didntHappen", followUp: f, moveToKey: null });
                }}
              >
                {t(`rhythm.session.followUp.${key}`)}
              </button>
            ))}
          </div>
          {showMoveChips && (
            <>
              <DayChips keys={chipKeys} movedTo={movedTo} label={chipLabel} onPick={(k) => run({ answer: "didntHappen", followUp: "moved", moveToKey: k })} />
              {moveTime}
            </>
          )}
          <p className="text-xs text-muted-foreground">{t("rhythm.session.followUp.optional")}</p>
        </div>
      )}

      {notSaved}

      {unanswered && (
        <button
          type="button"
          disabled={dimmed}
          className="relative inline-flex min-h-11 items-center text-sm text-muted-foreground underline before:absolute before:inset-y-0 before:start-1/2 before:w-11 before:-translate-x-1/2 before:content-[''] hover:no-underline disabled:pointer-events-none rtl:before:translate-x-1/2"
          onClick={dontAsk}
        >
          {t("rhythm.session.dontAsk")}
        </button>
      )}
    </li>
  );
}

function DayChips({
  keys,
  movedTo,
  label,
  onPick,
}: {
  keys: string[];
  movedTo: string | null;
  label: (key: string) => string;
  onPick: (key: string) => void;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {keys.map((k) => (
        <button
          key={k}
          type="button"
          aria-pressed={movedTo === k}
          className={cn(
            "min-h-11 min-w-11 rounded-full border px-3 text-sm hover:bg-muted",
            movedTo === k ? "border-primary bg-primary/10 font-medium" : "border-input"
          )}
          onClick={() => {
            if (movedTo !== k) onPick(k);
          }}
        >
          {label(k)}
        </button>
      ))}
    </div>
  );
}
