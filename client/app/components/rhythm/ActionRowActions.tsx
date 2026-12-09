import { useEffect, useRef, useState, type SyntheticEvent } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { Eye, MoreHorizontal } from "lucide-react";
import { useApi } from "~/api/useApi";
import { DELETE_ACTION, UPDATE_ACTION } from "~/api/queries";
import { ConfirmDialog } from "~/components/ui/confirm-dialog";
import NotesModal from "~/components/notes/NotesModal";
import type { ActionReturnState } from "~/components/actions/returnState";
import { toLocalDateString, parseDateOnly } from "~/utils/dateUtils";
import { cn } from "~/lib/utils";
import ActionDateTimeDialog from "./ActionDateTimeDialog";
import NotSavedLine from "./NotSavedLine";
import { IconButton } from "~/components/ui/icon-button";

export type RowMenuItem = { key: string; label: string; onSelect: () => void };

export type RowActionLike = {
  id: string;
  title: string;
  tbd?: string | Date | null;
  startTimeOfDay?: string | null;
  isGathered?: boolean | null;
};

type Props = {
  action: RowActionLike;
  /** Where the action's page goes back to. */
  returnState?: ActionReturnState;
  /** The day the row sits on when the action carries no `tbd` of its own (Today's rows). */
  dateKey?: string | null;
  /** Replaces the built-in date and time dialog with the caller's own (the look-ahead's panel, Focus's popover). */
  onDateTime?: () => void;
  /** A date or time change that saved. */
  onChanged?: (values: { dateKey: string | null; time: string | null }) => void;
  /** A delete that saved. */
  onDeleted?: (id: string) => void;
  /** Present only where the row can move that way. */
  onMoveUp?: () => void;
  onMoveDown?: () => void;
  /** Items only this surface has, placed before Delete (the look-ahead's Remove). */
  extraItems?: RowMenuItem[];
  className?: string;
};

// What reaches the row from here would start a drag or cross the item out.
const stop = (e: SyntheticEvent) => e.stopPropagation();

/**
 * The two controls on the right of every action row (feedback item 1): View,
 * which opens the action, and More, a menu with everything else. Pressing
 * either never crosses the row out or picks it up: pointer, touch and key
 * events stop here, before the row's own handlers (item 2). Its dialogs
 * render inside this wrapper so the same guard covers them.
 */
export default function ActionRowActions({
  action,
  returnState,
  dateKey,
  onDateTime,
  onChanged,
  onDeleted,
  onMoveUp,
  onMoveDown,
  extraItems = [],
  className,
}: Props) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { call } = useApi();
  const [menuOpen, setMenuOpen] = useState(false);
  const [dateTimeOpen, setDateTimeOpen] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteFailed, setDeleteFailed] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const moreRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: MouseEvent | TouchEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setMenuOpen(false);
      moreRef.current?.focus();
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("touchstart", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  const tbdKey = action.tbd ? toLocalDateString(parseDateOnly(action.tbd)) : null;

  const items: RowMenuItem[] = [
    { key: "dateTime", label: t("rhythm.row.dateTime"), onSelect: onDateTime ?? (() => setDateTimeOpen(true)) },
    { key: "note", label: t("rhythm.row.note"), onSelect: () => setNotesOpen(true) },
    ...(onMoveUp ? [{ key: "moveUp", label: t("rhythm.today.moveUp"), onSelect: onMoveUp }] : []),
    ...(onMoveDown ? [{ key: "moveDown", label: t("rhythm.today.moveDown"), onSelect: onMoveDown }] : []),
    ...extraItems,
    { key: "delete", label: t("rhythm.row.delete"), onSelect: () => setDeleteOpen(true) },
  ];

  const saveDateTime = async ({ dateKey: nextDate, time }: { dateKey: string | null; time: string | null }) => {
    const res = await call({
      query: UPDATE_ACTION,
      variables: {
        id: action.id,
        ...(action.isGathered ? {} : { tbd: nextDate }),
        startTimeOfDay: time ?? "",
      },
    });
    if (!res?.updateAction) return false;
    onChanged?.({ dateKey: action.isGathered ? (tbdKey ?? dateKey ?? null) : nextDate, time });
    return true;
  };

  const confirmDelete = async () => {
    setDeleteFailed(false);
    const res = await call({ query: DELETE_ACTION, variables: { id: action.id } });
    if (!res) {
      setDeleteFailed(true);
      return;
    }
    onDeleted?.(action.id);
  };

  const viewLabel = t("rhythm.row.viewLabel", { title: action.title });
  const moreLabel = t("rhythm.row.moreLabel", { title: action.title });

  return (
    <div
      ref={rootRef}
      className={cn("relative flex shrink-0 items-center gap-0.5", className)}
      data-row-actions
      onPointerDown={stop}
      onMouseDown={stop}
      onTouchStart={stop}
      onKeyDown={stop}
    >
      <button
        type="button"
        title={viewLabel}
        aria-label={viewLabel}
        className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-md px-2 text-sm text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        onClick={() => navigate(`/activities/action/${action.id}`, { state: returnState })}
      >
        <Eye className="size-4 shrink-0" aria-hidden />
        <span className="hidden sm:inline" aria-hidden>
          {t("rhythm.row.view")}
        </span>
      </button>
      <IconButton
        label={moreLabel}
        unstyled
        ref={moreRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        onClick={() => setMenuOpen((o) => !o)}
      >
        <MoreHorizontal className="size-4" aria-hidden />
      </IconButton>
      {menuOpen && (
        <div
          role="menu"
          aria-label={moreLabel}
          className="absolute end-0 top-full z-50 mt-1 w-max min-w-32 max-w-[calc(100vw-3rem)] rounded-md border bg-popover py-1 text-sm shadow-md"
        >
          {items.map((item) => (
            <button
              key={item.key}
              type="button"
              role="menuitem"
              className="block w-full px-3 py-2 text-start hover:bg-muted"
              onClick={() => {
                setMenuOpen(false);
                item.onSelect();
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
      {deleteFailed && (
        <NotSavedLine
          className="absolute end-0 top-full z-10 mt-1 whitespace-nowrap rounded bg-card px-2 py-1 shadow-sm"
          onRetry={() => setDeleteOpen(true)}
        />
      )}
      {dateTimeOpen && (
        <ActionDateTimeDialog
          title={action.title}
          dateKey={tbdKey ?? dateKey ?? null}
          time={action.startTimeOfDay ?? null}
          dateEditable={!action.isGathered}
          onSave={saveDateTime}
          onClose={() => setDateTimeOpen(false)}
        />
      )}
      {notesOpen && (
        <NotesModal entityType="action" entityId={action.id} entityTitle={action.title} onClose={() => setNotesOpen(false)} />
      )}
      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={() => setDeleteOpen(false)}
        title={t("actions.deleteActionTitle")}
        description={t("actions.cannotUndo")}
        confirmLabel={t("actions.delete")}
        // No red on rhythm screens (spec §4.9, rhythmFences): the default confirm.
        onConfirm={confirmDelete}
      />
    </div>
  );
}
