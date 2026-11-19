import { useState } from "react";
import { cn } from "~/lib/utils";
import NotSavedLine from "~/components/rhythm/NotSavedLine";
import type { LookAheadAction } from "./types";

type Props = {
  items: LookAheadAction[];
  /** The shown days an item can be placed on. */
  dayKeys: string[];
  dayLabel: (dateKey: string) => string;
  /** The button that opens an item's day chips: "Place on…" or "Keep on…". */
  placeLabel: string;
  onPlace: (actionId: string, dateKey: string) => void;
  /** Items whose save failed, each with its Try again (W29). */
  failed: Record<string, () => void>;
  /** The day last chosen for an item while its save is out or has failed. */
  pending: Record<string, string>;
};

/**
 * A list of actions that can be placed on a shown day: "No date yet" (W23, AC-44),
 * "From before" and "From the gap" (W37). Each row has its own "Place on…" or
 * "Keep on…" opening the shown days as chips; a placed row leaves the list once
 * the server has it. Titles and the button only: nothing is counted (§4.9).
 */
export default function PlaceList({ items, dayKeys, dayLabel, placeLabel, onPlace, failed, pending }: Props) {
  const [openId, setOpenId] = useState<string | null>(null);

  return (
    <ul className="space-y-2">
      {items.map((a) => {
        const open = openId === a.id;
        return (
          <li key={a.id} data-testid="place-row" className="space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-x-3">
              <span className="min-w-0 break-words text-sm">{a.title}</span>
              <button
                type="button"
                aria-expanded={open}
                className="inline-flex min-h-11 shrink-0 items-center text-sm font-medium text-primary underline hover:no-underline"
                onClick={() => setOpenId(open ? null : a.id)}
              >
                {placeLabel}
              </button>
            </div>
            {open && (
              <div className="flex flex-wrap gap-2">
                {dayKeys.map((k) => (
                  <button
                    key={k}
                    type="button"
                    aria-pressed={pending[a.id] === k}
                    className={cn(
                      "inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border px-3 text-sm hover:bg-muted",
                      pending[a.id] === k ? "border-primary bg-primary/10 font-medium" : "border-input"
                    )}
                    onClick={() => onPlace(a.id, k)}
                  >
                    {dayLabel(k)}
                  </button>
                ))}
              </div>
            )}
            {failed[a.id] && <NotSavedLine className="py-1.5" onRetry={failed[a.id]} />}
          </li>
        );
      })}
    </ul>
  );
}
