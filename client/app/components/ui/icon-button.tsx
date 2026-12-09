import * as React from "react";
import { createPortal } from "react-dom";
import { Button, buttonVariants } from "~/components/ui/button";
import { Spinner } from "~/components/ui/spinner";
import { cn } from "~/lib/utils";

type ButtonProps = React.ComponentProps<typeof Button>;

export type IconButtonProps = Omit<ButtonProps, "aria-label" | "title" | "asChild"> & {
  /** The button's name: its screen-reader label and its tooltip. Required. */
  label: string;
  /**
   * Render a plain `<button>` styled only by `className`, for rows and bars
   * that draw their own buttons. The label and tooltip are the same.
   */
  unstyled?: boolean;
};

/**
 * Every icon-only button in the app (feedback item 5). One `label` gives the
 * button its `aria-label` (phones show no tooltips, so the name must not
 * depend on one) and a tooltip on hover and on keyboard focus. The tooltip is
 * drawn in a portal at a fixed position, so a scrolling or clipped container
 * can't cut it off; it isn't shown for touch, and a press or Escape hides it.
 * `test/iconButtonFence.test.ts` fails on an icon-only button that doesn't
 * come through here.
 */
export const IconButton = React.forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { label, unstyled = false, variant, size, loading = false, disabled, type = "button", className, onPointerEnter, onPointerLeave, onPointerDown, onFocus, onBlur, onKeyDown, children, ...props },
  forwardedRef
) {
  const innerRef = React.useRef<HTMLButtonElement | null>(null);
  const [tip, setTip] = React.useState<{ x: number; y: number; below: boolean } | null>(null);

  const setRef = (node: HTMLButtonElement | null) => {
    innerRef.current = node;
    if (typeof forwardedRef === "function") forwardedRef(node);
    else if (forwardedRef) forwardedRef.current = node;
  };

  const show = () => {
    const r = innerRef.current?.getBoundingClientRect();
    if (!r) return;
    // Above the button, or below it when there's no room above.
    const below = r.top < 36;
    setTip({ x: r.left + r.width / 2, y: below ? r.bottom + 6 : r.top - 6, below });
  };
  const hide = () => setTip(null);

  React.useEffect(() => {
    if (!tip) return;
    window.addEventListener("scroll", hide, true);
    window.addEventListener("resize", hide);
    return () => {
      window.removeEventListener("scroll", hide, true);
      window.removeEventListener("resize", hide);
    };
  }, [tip]);

  const handlers = {
    onPointerEnter: (e: React.PointerEvent<HTMLButtonElement>) => {
      onPointerEnter?.(e);
      if (e.pointerType !== "touch") show();
    },
    onPointerLeave: (e: React.PointerEvent<HTMLButtonElement>) => {
      onPointerLeave?.(e);
      hide();
    },
    // A press closes it: what the button opens shouldn't sit under its own label.
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      onPointerDown?.(e);
      hide();
    },
    onFocus: (e: React.FocusEvent<HTMLButtonElement>) => {
      onFocus?.(e);
      let keyboard = true;
      try {
        keyboard = e.currentTarget.matches(":focus-visible");
      } catch {
        // An engine without :focus-visible: show it.
      }
      if (keyboard) show();
    },
    onBlur: (e: React.FocusEvent<HTMLButtonElement>) => {
      onBlur?.(e);
      hide();
    },
    onKeyDown: (e: React.KeyboardEvent<HTMLButtonElement>) => {
      onKeyDown?.(e);
      if (e.key === "Escape" && tip) hide();
    },
  };

  const common = {
    ref: setRef,
    type,
    "aria-label": label,
    ...handlers,
  };

  return (
    <>
      {unstyled ? (
        <button {...props} {...common} className={className} disabled={disabled || loading} aria-busy={loading || undefined}>
          {children}
        </button>
      ) : (
        // Button's own look, drawn here: Button doesn't forward a ref (React 18), and the tooltip measures this one.
        <button
          {...props}
          {...common}
          data-slot="button"
          className={cn(buttonVariants({ variant, size: size ?? "icon", className }))}
          disabled={disabled || loading}
          aria-busy={loading || undefined}
        >
          {loading && <Spinner />}
          {children}
        </button>
      )}
      {tip &&
        typeof document !== "undefined" &&
        createPortal(
          <span
            role="tooltip"
            // The button's aria-label already names it; read once, not twice.
            aria-hidden
            className={cn(
              "pointer-events-none fixed z-[100] -translate-x-1/2 whitespace-nowrap rounded-md bg-foreground px-2 py-1 text-xs font-medium text-background shadow-md",
              !tip.below && "-translate-y-full"
            )}
            style={{ left: tip.x, top: tip.y }}
          >
            {label}
          </span>,
          document.body
        )}
    </>
  );
});
