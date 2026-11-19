import { Link } from "react-router";
import { useTranslation } from "react-i18next";
import { useAppDate } from "~/i18n/useAppDate";
import { parseDateOnly } from "~/utils/dateUtils";

export type RhythmStatus = {
  state: "first" | "next" | "dueToday" | "wasDue" | "inProgress";
  switchDateKey: string;
  spacingDays: number;
  nextDueKey: string | null;
  inProgressSessionId: string | null;
};

/**
 * The session line under Today's date (build plan §5 SR2, spec §4.1): one
 * quiet line, never a pop-up, never a number of days (AC-13). Its five forms
 * come straight from `rhythmStatus`'s `state`. The link sits at the line's
 * end (W2) and always points at `/session` (SR6 — the route doesn't exist
 * yet, so it may 404 until that stage lands).
 */
export default function SessionLine({ status }: { status: RhythmStatus }) {
  const { t } = useTranslation();
  const { fmt } = useAppDate();

  const dateText = (key: string) => fmt(parseDateOnly(key), "weekdayDayMonth");

  let line: string;
  let linkLabel: string;
  switch (status.state) {
    case "first":
      line = t("rhythm.today.session.first");
      linkLabel = t("rhythm.today.session.start");
      break;
    case "dueToday":
      line = t("rhythm.today.session.dueToday");
      linkLabel = t("rhythm.today.session.start");
      break;
    case "wasDue":
      line = t("rhythm.today.session.wasDue", { date: status.nextDueKey ? dateText(status.nextDueKey) : "" });
      linkLabel = t("rhythm.today.session.start");
      break;
    case "inProgress":
      line = t("rhythm.today.session.inProgress");
      linkLabel = t("rhythm.today.session.continue");
      break;
    case "next":
    default:
      line = t("rhythm.today.session.next", { date: status.nextDueKey ? dateText(status.nextDueKey) : "" });
      linkLabel = t("rhythm.today.session.startNow");
      break;
  }

  return (
    <p className="text-sm text-muted-foreground" data-testid="session-line">
      {line}
      {" · "}
      <Link to="/session" className="font-medium text-foreground underline hover:no-underline">
        {linkLabel}
      </Link>
    </p>
  );
}
