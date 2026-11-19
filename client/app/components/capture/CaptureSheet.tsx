import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useApi } from "~/api/useApi";
import { CAPTURE_ACTION } from "~/api/queries";
import { Button } from "~/components/ui/button";
import { DateField } from "~/components/ui/date-field";
import { Input } from "~/components/ui/input";
import NotSavedLine from "~/components/rhythm/NotSavedLine";
import { useAppDate } from "~/i18n/useAppDate";
import { cn } from "~/lib/utils";
import { addDaysToDateKey, parseDateOnly, toLocalDateString } from "~/utils/dateUtils";
import { useFocusTrap } from "~/utils/useFocusTrap";
import { useSubmitGuard } from "~/utils/useSubmitGuard";

/** The title's limit after trimming (build plan §6.4, AC-25). */
export const CAPTURE_TITLE_MAX = 200;

/** What a saved capture tells its host: the day it landed on (null: no date) and the words for the toast. */
export type CapturedInfo = { dateKey: string | null; toast: string };

type Props = {
  onClose: () => void;
  onCaptured: (info: CapturedInfo) => void;
  /**
   * A day the sheet is fixed to (SR7: "+ Add to <day>" on a look-ahead day):
   * it is shown as the one placement and the capture saves to it. A day earlier
   * than the key at save is moved up to it, as any chosen day is. Absent, the
   * sheet is as it always was.
   */
  fixedDateKey?: string;
};

type DayChoice = "today" | "tomorrow" | "weekday" | "pick" | "none";

/**
 * Quick capture (build plan §5 SR3, W8-W12, W30): a title, an optional day, an
 * optional time, nothing else. A bottom sheet on a phone, a small centred
 * modal from `md` up. Focus starts in the title and stays in the sheet;
 * Escape or a click outside closes it at once, even with a title typed (W12).
 *
 * Capture's "today" is the client's key **at save**, not at open: the Today
 * chip sends no `dateKey`, and any chosen day earlier than the key at save is
 * moved up to it, so a sheet left open past midnight can't send a refused date.
 */
export default function CaptureSheet({ onClose, onCaptured, fixedDateKey }: Props) {
  const { t } = useTranslation();
  const { fmt } = useAppDate();
  const { call } = useApi();
  const { submitting, run } = useSubmitGuard();
  const panelRef = useRef<HTMLDivElement>(null);
  useFocusTrap(panelRef, true, onClose);

  // Chips are worked out once, at open; the key at save is read again below.
  const [openedToday] = useState(() => toLocalDateString(new Date()));
  const tomorrowKey = addDaysToDateKey(openedToday, 1);
  // W9: the next named weekday is the day after tomorrow, so it never repeats
  // the Tomorrow chip and always sits inside the look-ahead's window.
  const weekdayKey = addDaysToDateKey(openedToday, 2);

  const [title, setTitle] = useState("");
  const [choice, setChoice] = useState<DayChoice>("today");
  // On a phone the day starts as one "Today" chip; tapping it shows the rest.
  const [dayOpen, setDayOpen] = useState(false);
  const [pickedKey, setPickedKey] = useState(openedToday);
  const [timeOpen, setTimeOpen] = useState(false);
  const [time, setTime] = useState("");
  const [titleError, setTitleError] = useState<string | null>(null);
  const [saveFailed, setSaveFailed] = useState(false);

  const chipKeyFor = (c: DayChoice): string | null => {
    switch (c) {
      case "today":
        return null;
      case "tomorrow":
        return tomorrowKey;
      case "weekday":
        return weekdayKey;
      case "pick":
        return pickedKey;
      case "none":
        return null;
    }
  };

  const chooseDay = (c: DayChoice) => {
    setChoice(c);
    if (c === "none") {
      setTimeOpen(false);
      setTime("");
    }
  };

  const save = () =>
    run(async () => {
      const trimmed = title.trim();
      if (trimmed.length === 0) {
        setTitleError(t("rhythm.capture.errors.titleEmpty"));
        return;
      }
      if (trimmed.length > CAPTURE_TITLE_MAX) {
        setTitleError(t("rhythm.capture.errors.titleTooLong"));
        return;
      }
      setTitleError(null);
      setSaveFailed(false);

      // The key at save, not at open (the midnight trap).
      const todayKey = toLocalDateString(new Date());
      const noDate = !fixedDateKey && choice === "none";
      let dateKey: string | null = null;
      const chosen = fixedDateKey ?? chipKeyFor(choice);
      if (!noDate && chosen) dateKey = chosen < todayKey ? todayKey : chosen;
      const variables: Record<string, unknown> = { title: trimmed, todayKey };
      if (noDate) variables.noDate = true;
      else if (dateKey) variables.dateKey = dateKey;
      if (!noDate && timeOpen && time) variables.startTimeOfDay = time;

      const res = await call({ query: CAPTURE_ACTION, variables });
      if (!res?.captureAction) {
        // A failed save keeps the text and the day, with "Not saved." in the sheet (W29).
        setSaveFailed(true);
        return;
      }
      const landedOn = noDate ? null : dateKey ?? todayKey;
      let toast: string;
      if (landedOn === null) toast = t("rhythm.capture.added.noDate");
      else if (landedOn === todayKey) toast = t("rhythm.capture.added.today");
      else toast = t("rhythm.capture.added.day", { day: fmt(parseDateOnly(landedOn), "weekday") });
      onCaptured({ dateKey: landedOn, toast });
    });

  const chip = (selected: boolean, extra?: string) =>
    cn(
      "inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border px-4 text-sm",
      selected ? "border-primary bg-primary/10 font-medium text-primary" : "border-input hover:bg-muted",
      extra
    );
  // Before the day opens on a phone only the selected chip shows; from `md` up they all do (W30).
  const hiddenUntilOpen = (c: DayChoice) => (!dayOpen && choice !== c ? "hidden md:inline-flex" : undefined);

  const weekdayLabel = fmt(parseDateOnly(weekdayKey), "weekday");
  // Fixed to a day: the one placement, shown selected and not a choice.
  const fixedLabel = fixedDateKey ? fmt(parseDateOnly(fixedDateKey), "weekdayDayMonth") : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 md:items-center md:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={t("rhythm.capture.dialogLabel")}
      data-testid="capture-sheet"
    >
      <div
        ref={panelRef}
        className="w-full space-y-3 rounded-t-xl border bg-card p-4 shadow-lg md:max-w-md md:rounded-lg"
        onClick={(e) => e.stopPropagation()}
      >
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <div className="space-y-1">
            <Input
              data-autofocus
              aria-label={t("rhythm.capture.titleLabel")}
              placeholder={t("rhythm.capture.titlePlaceholder")}
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                if (titleError) setTitleError(null);
              }}
              aria-invalid={Boolean(titleError)}
              aria-describedby={titleError ? "capture-title-error" : undefined}
              autoComplete="off"
            />
            {titleError && (
              <p id="capture-title-error" role="alert" className="text-sm text-amber-600">
                {titleError}
              </p>
            )}
          </div>

          <div role="group" aria-label={t("rhythm.capture.dayLabel")} className="flex flex-wrap gap-2">
            {fixedLabel ? (
              <span data-testid="capture-fixed-day" className={chip(true, "min-w-0 break-words")}>
                {fixedLabel}
              </span>
            ) : (
              <>
            <button
              type="button"
              className={chip(choice === "today", hiddenUntilOpen("today"))}
              aria-pressed={choice === "today"}
              onClick={() => {
                chooseDay("today");
                setDayOpen(true);
              }}
            >
              {t("rhythm.capture.today")}
            </button>
            <button
              type="button"
              className={chip(choice === "tomorrow", hiddenUntilOpen("tomorrow"))}
              aria-pressed={choice === "tomorrow"}
              onClick={() => chooseDay("tomorrow")}
            >
              {t("rhythm.capture.tomorrow")}
            </button>
            <button
              type="button"
              className={chip(choice === "weekday", hiddenUntilOpen("weekday"))}
              aria-pressed={choice === "weekday"}
              onClick={() => chooseDay("weekday")}
            >
              {weekdayLabel}
            </button>
            <button
              type="button"
              className={chip(choice === "pick", hiddenUntilOpen("pick"))}
              aria-pressed={choice === "pick"}
              onClick={() => chooseDay("pick")}
            >
              {t("rhythm.capture.pickDate")}
            </button>
            <button
              type="button"
              className={chip(choice === "none", hiddenUntilOpen("none"))}
              aria-pressed={choice === "none"}
              onClick={() => chooseDay("none")}
            >
              {t("rhythm.capture.noDate")}
            </button>
              </>
            )}
            {choice !== "none" && (
              <button
                type="button"
                className={chip(timeOpen)}
                aria-pressed={timeOpen}
                aria-expanded={timeOpen}
                onClick={() => setTimeOpen((o) => !o)}
              >
                {t("rhythm.capture.time")}
              </button>
            )}
          </div>

          {!fixedDateKey && choice === "pick" && (
            <DateField
              aria-label={t("rhythm.capture.pickDateLabel")}
              min={openedToday}
              value={pickedKey}
              // No earlier day can be picked: a typed one snaps to the first allowed day (AC-71).
              onChange={(e) => setPickedKey(e.target.value && e.target.value >= openedToday ? e.target.value : openedToday)}
            />
          )}

          {timeOpen && choice !== "none" && (
            <Input
              type="time"
              dir="ltr"
              aria-label={t("rhythm.capture.timeLabel")}
              value={time}
              onChange={(e) => setTime(e.target.value)}
            />
          )}

          {saveFailed && <NotSavedLine onRetry={save} />}

          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" className="hidden min-h-11 md:inline-flex" onClick={onClose}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" className="min-h-11 min-w-11" loading={submitting}>
              {t("rhythm.capture.submit")}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
