import { useId } from "react";
import { useTranslation } from "react-i18next";

export type ReviewSetting = "ask" | "dontAsk" | "justToKnow";

type Props = {
  value: ReviewSetting;
  onChange: (value: ReviewSetting) => void;
  disabled?: boolean;
};

const OPTIONS: Array<{ value: ReviewSetting; label: string; help: string }> = [
  { value: "ask", label: "rhythm.reviewSetting.ask", help: "rhythm.reviewSetting.askHelp" },
  { value: "dontAsk", label: "rhythm.reviewSetting.dontAsk", help: "rhythm.reviewSetting.dontAskHelp" },
  { value: "justToKnow", label: "rhythm.reviewSetting.justToKnow", help: "rhythm.reviewSetting.justToKnowHelp" },
];

/**
 * The review setting on an action, interval or routine (build plan §5 SR3,
 * plate 9, W39): three radio choices, each with a line of help written so
 * "Don't ask" (crossable, never asked) and "Just to know" (not crossable) can
 * be told apart.
 */
export default function ReviewSettingField({ value, onChange, disabled }: Props) {
  const { t } = useTranslation();
  const name = useId();
  return (
    <fieldset className="space-y-2" disabled={disabled} data-testid="review-setting">
      <legend className="text-sm font-medium">{t("rhythm.reviewSetting.label")}</legend>
      {OPTIONS.map((o) => {
        const id = `${name}-${o.value}`;
        return (
          <div key={o.value} className="flex items-start gap-2">
            <input
              id={id}
              type="radio"
              name={name}
              value={o.value}
              checked={value === o.value}
              onChange={() => onChange(o.value)}
              aria-describedby={`${id}-help`}
              className="mt-1 size-4 shrink-0"
            />
            <label htmlFor={id} className="text-sm">
              <span className="font-medium">{t(o.label)}</span>
              <span id={`${id}-help`} className="block text-xs text-muted-foreground">
                {t(o.help)}
              </span>
            </label>
          </div>
        );
      })}
    </fieldset>
  );
}
