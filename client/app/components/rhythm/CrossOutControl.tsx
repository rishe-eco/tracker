import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "~/lib/utils";

type ControlProps = {
  crossed: boolean;
  onToggle: () => void;
  /** The row's own title: what the button shows, and part of its accessible name. */
  title: string;
  disabled?: boolean;
  /** On the title inside the button (`truncate`, `line-clamp-1`), never on the button: its overflow would clip the hit area. */
  className?: string;
};

/**
 * The row's title, as the control that crosses it out (feedback item 1,
 * replacing SR1's square, W26): a tap crosses, a second tap uncrosses. It is
 * `aria-pressed` and named "Cross out <title>" / "Uncross <title>", so the
 * visible title stays inside the name. The click is stopped here rather than
 * left to each caller to remember: a row this sits in may be, or become, a
 * link (AC-21). It spans its column, and a `::before` reaches 8 px above and
 * below the 28 px line, for PD-16's 44 px hit area without a taller row. The
 * title wraps or truncates as the caller's `className` says, on an inner span:
 * `overflow: hidden` on the button itself would clip that `::before`.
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
      className="relative -my-1 block w-full min-w-0 rounded py-1 text-start before:absolute before:inset-x-0 before:-inset-y-2 before:content-[''] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed"
    >
      <span className={cn("block", className)}>
        <CrossedTitle crossed={crossed}>{title}</CrossedTitle>
      </span>
    </button>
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
