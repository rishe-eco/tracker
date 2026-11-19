/**
 * How a day's rows are ordered by hand (spec §2.2 #8, AC-11, AC-74): one group
 * only, a shared start time or "Any time". Today and each look-ahead day share
 * this, so a drop, Move up and Move down mean the same on both.
 */
export type OrderableItem = {
  action: { id: string; startTimeOfDay?: string | null };
  crossed: boolean;
};

/** One ordering group: a shared start time, or "Any time" (null) — §2.2 #8. */
export function groupKeyOf(item: OrderableItem): string {
  return item.action.startTimeOfDay ?? "__any__";
}

/**
 * Each item's position and size within its own group — a list mixes several
 * distinct start-time groups, so Move up/down's edges (W27: hidden at the
 * top/bottom of a row's own group) can't be read off the flat index.
 */
export function groupPositions<T extends OrderableItem>(list: T[]): Map<string, { idx: number; size: number }> {
  const sizes = new Map<string, number>();
  for (const item of list) {
    const k = groupKeyOf(item);
    sizes.set(k, (sizes.get(k) ?? 0) + 1);
  }
  const counters = new Map<string, number>();
  const result = new Map<string, { idx: number; size: number }>();
  for (const item of list) {
    const k = groupKeyOf(item);
    const idx = counters.get(k) ?? 0;
    counters.set(k, idx + 1);
    result.set(item.action.id, { idx, size: sizes.get(k)! });
  }
  return result;
}

/** Substitutes a group's non-crossed members with a new order, in place. */
export function reorderGroup<T extends OrderableItem>(all: T[], groupKey: string, newOrderIds: string[]): T[] {
  const byId = new Map(all.map((i) => [i.action.id, i]));
  let ptr = 0;
  return all.map((i) => {
    if (i.crossed || groupKeyOf(i) !== groupKey) return i;
    const id = newOrderIds[ptr];
    ptr++;
    return byId.get(id) ?? i;
  });
}
