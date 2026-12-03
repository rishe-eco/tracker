import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "~/components/ui/button";
import { DateField } from "~/components/ui/date-field";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";

type Props = {
  title: string;
  /** The item's day as a Gregorian "yyyy-MM-dd", or null for no date. */
  dateKey: string | null;
  /** "HH:mm", or null for any time. */
  time: string | null;
  /** False for a gathered item (a routine's or an interval's): its day is the source's, so only the time changes. */
  dateEditable: boolean;
  /** Saves; true when it landed. A false keeps the dialog open with an error. */
  onSave: (values: { dateKey: string | null; time: string | null }) => Promise<boolean>;
  onClose: () => void;
};

/**
 * "Date and time" from a row's More menu (feedback items 1 and 3): one date,
 * and an optional time for that date, whichever day it is. Values cross the
 * wire as Gregorian keys (`DateField` converts at its edges, convention 7e).
 */
export default function ActionDateTimeDialog({ title, dateKey, time, dateEditable, onSave, onClose }: Props) {
  const { t } = useTranslation();
  const [date, setDate] = useState(dateKey ?? "");
  const [timeText, setTimeText] = useState(time ?? "");
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  const save = async () => {
    if (saving) return;
    setSaving(true);
    setFailed(false);
    const ok = await onSave({ dateKey: date || null, time: timeText || null });
    setSaving(false);
    if (ok) onClose();
    else setFailed(true);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="action-date-time-title"
      onClick={() => !saving && onClose()}
      onKeyDown={(e) => {
        if (e.key === "Escape" && !saving) onClose();
      }}
    >
      <div className="w-full max-w-sm space-y-4 rounded-lg border bg-card p-4 shadow-lg" onClick={(e) => e.stopPropagation()}>
        <h3 id="action-date-time-title" className="font-medium break-words">
          {t("rhythm.row.dateTimeTitle", { title })}
        </h3>
        {dateEditable ? (
          <div className="space-y-1">
            <Label htmlFor="action-date-time-date">{t("rhythm.row.date")}</Label>
            <div className="flex items-center gap-2">
              <DateField
                id="action-date-time-date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="flex-1"
              />
              {date && (
                <Button type="button" variant="ghost" size="sm" onClick={() => setDate("")}>
                  {t("rhythm.row.noDate")}
                </Button>
              )}
            </div>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">{t("rhythm.row.timeOnly")}</p>
        )}
        <div className="space-y-1">
          <Label htmlFor="action-date-time-time">{t("rhythm.row.time")}</Label>
          <Input
            id="action-date-time-time"
            type="time"
            dir="ltr"
            value={timeText}
            onChange={(e) => setTimeText(e.target.value)}
          />
          <p className="text-xs text-muted-foreground">{t("rhythm.row.timeHint")}</p>
        </div>
        {failed && (
          <p role="alert" className="text-sm text-amber-600">
            {t("rhythm.notSaved.message")}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" size="sm" onClick={onClose} disabled={saving}>
            {t("common.cancel")}
          </Button>
          <Button type="button" size="sm" onClick={save} loading={saving}>
            {t("common.save")}
          </Button>
        </div>
      </div>
    </div>
  );
}
