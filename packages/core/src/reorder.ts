/** Moving groups, items and list elements (pure, without UI). */

interface Item { id: string }
interface Group { id: string; kind: string; items: Item[]; parent?: string }

/** Move element from `from` to `to`, `to` is the index in the result (as in dnd-kit). */
export function arrayMove<T>(list: readonly T[], from: number, to: number): T[] {
  if (from < 0 || from >= list.length) return list.slice();
  const out = list.slice();
  const [el] = out.splice(from, 1);
  out.splice(Math.max(0, Math.min(to, out.length)), 0, el);
  return out;
}

/** Move the group with id `groupId` to position `toIndex` among the groups of its level. Unknown id: the list stays the same. */
export function moveGroup<G extends Group>(groups: readonly G[], groupId: string, toIndex: number): readonly G[] {
  const from = groups.findIndex((g) => g.id === groupId);
  if (from < 0) return groups;
  const level = groups.filter((g) => g.parent === groups[from].parent);
  const to = groups.indexOf(level[Math.max(0, Math.min(toIndex, level.length - 1))]);
  return from === to ? groups : arrayMove(groups, from, to);
}

/**
 * Move item `itemId` into group `toGroupId` at position `toIndex`, also from another group.
 * Only between groups of the same kind (service or bookmark groups): homepage separates services.yaml and
 * bookmarks.yaml. If the move is not allowed or changes nothing, `groups` stays unchanged (same reference).
 * Unaffected groups keep their objects so that the history only sees what is necessary as a change.
 */
export function moveItem<G extends Group>(groups: readonly G[], itemId: string, toGroupId: string, toIndex: number): readonly G[] {
  const src = groups.find((g) => g.items.some((i) => i.id === itemId));
  const dst = groups.find((g) => g.id === toGroupId);
  if (!src || !dst || src.kind !== dst.kind) return groups;
  const from = src.items.findIndex((i) => i.id === itemId);
  const item = src.items[from];

  if (src === dst) {
    const to = Math.max(0, Math.min(toIndex, src.items.length - 1));
    if (from === to) return groups;
    return groups.map((g) => (g === src ? { ...g, items: arrayMove(g.items, from, to) } : g));
  }
  const to = Math.max(0, Math.min(toIndex, dst.items.length));
  return groups.map((g) => {
    if (g === src) return { ...g, items: g.items.filter((i) => i.id !== itemId) };
    if (g === dst) return { ...g, items: [...g.items.slice(0, to), item, ...g.items.slice(to)] };
    return g;
  });
}

/**
 * Move several items to the end of group `toGroupId`, in the order they are shown (nested groups follow the items of
 * their group). Items already there keep their place. Same reference if an item does not fit the kind of the target.
 */
export function moveItems<G extends Group>(groups: readonly G[], itemIds: ReadonlySet<string>, toGroupId: string): readonly G[] {
  const dst = groups.find((g) => g.id === toGroupId);
  const shown = (parent?: string): G[] => groups.filter((g) => g.parent === parent).flatMap((g) => [g, ...shown(g.id)]);
  const from = shown().filter((g) => g !== dst && g.items.some((i) => itemIds.has(i.id)));
  if (!dst || !from.length || from.some((g) => g.kind !== dst.kind)) return groups;
  const moved = from.flatMap((g) => g.items.filter((i) => itemIds.has(i.id)));
  return groups.map((g) => (g === dst ? { ...g, items: [...g.items, ...moved] } : from.includes(g) ? { ...g, items: g.items.filter((i) => !itemIds.has(i.id)) } : g));
}

/** Remove several items. Unaffected groups keep their objects. */
export const removeItems = <G extends Group>(groups: readonly G[], itemIds: ReadonlySet<string>): G[] =>
  groups.map((g) => (g.items.some((i) => itemIds.has(i.id)) ? { ...g, items: g.items.filter((i) => !itemIds.has(i.id)) } : g));

/**
 * Moves within a subset of the list (e.g. only the left info widgets) and leaves the other
 * elements in place. `subsetIds` names the subset in the displayed order, `from` and
 * `to` are indices in this subset.
 */
export function reorderSubset<T extends { id: string }>(list: readonly T[], subsetIds: readonly string[], from: number, to: number): T[] {
  const inSubset = new Set(subsetIds);
  const subset = subsetIds.map((id) => list.find((x) => x.id === id)).filter((x): x is T => !!x);
  if (from < 0 || from >= subset.length) return list.slice();
  const moved = arrayMove(subset, from, to);
  let k = 0;
  return list.map((x) => (inSubset.has(x.id) ? moved[k++] : x));
}
