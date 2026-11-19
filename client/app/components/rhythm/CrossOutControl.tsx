import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "~/lib/utils";

type ControlProps = {
  crossed: boolean;
  onToggle: () => void;
  /** The row's own title — the control's accessible name. */
  title: string;
  disabled?: boolean;
  className?: string;
};

/**
 * The square control that crosses an action out, everywhere (build plan §5
 * SR1, W26): filled when crossed, `aria-pressed`, labelled by the row's own
 * title. The click is stopped here rather than left to each caller to
 * remember — a row this sits in may be, or become, a link (AC-21), and every
 * caller gets the guard for free.
 *
 * Visually a `size-4` square, like the checkbox's slot it replaces — but
 * PD-16 wants a 44×44 px hit area regardless, so a `::before` extends the
 * tappable zone 15 px past the 14 px padding box (1 px border: 14 + 15 + 15 = 44; 14 gave 42)
 * without widening what the eye sees. The 15 px trailing bleed would
 * otherwise sit under whatever a row places right next to the control (a
 * title, usually a link) — later in paint order, so it would win every tap
 * there — hence the built-in trailing margin, bigger than the bleed, rather
 * than leaving every caller to remember the clearance.
 */
export default function CrossOutControl({ crossed, onToggle, title, disabled, className }: ControlProps) {
  const { t } = useTranslation();
  return (
    <button
      type="button"
      data-testid="cross-out-control"
      aria-pressed={crossed}
      aria-label={crossed ? t("rhythm.crossOut.uncross", { title }) : t("rhythm.crossOut.cross", { title })}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
      className={cn(
        "relative me-4 size-4 shrink-0 rounded-[4px] border shadow-xs transition-colors before:absolute before:-inset-[15px] before:content-[''] disabled:cursor-not-allowed disabled:opacity-50",
        crossed ? "border-primary bg-primary" : "border-input bg-transparent hover:bg-muted",
        className
      )}
    />
  );
}

type TitleProps = {
  crossed: boolean;
  children: ReactNode;
  className?: string;
};

/**
 * Wraps a row's title so crossing draws a line across it rather than
 * switching `text-decoration-line` on (no browser animates that property) —
 * except under `prefers-reduced-motion`, where it simply appears (AC-22).
 */
export function CrossedTitle({ crossed, children, className }: TitleProps) {
  return (
    <span className={cn("relative inline-block max-w-full", className)}>
      {children}
      <span
        aria-hidden
        data-testid="cross-out-line"
        className={cn(
          "pointer-events-none absolute start-0 top-1/2 h-px bg-current transition-[width] duration-300 motion-reduce:transition-none motion-reduce:duration-0",
          crossed ? "w-full" : "w-0"
        )}
      />
    </span>
  );
}
