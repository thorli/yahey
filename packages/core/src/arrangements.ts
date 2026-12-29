/** Arrangements: where groups and cards stand. They work with any groups and never change services, bookmarks, titles or the look. */
import { DEFAULT_CONFIG, childGroups } from './model';
import type { Config, Group } from './types';

export const ARRANGEMENTS = ['dense', 'showcase', 'split', 'tabs', 'dock'] as const;
export type Arrangement = (typeof ARRANGEMENTS)[number];

type Place = Partial<Pick<Group, 'style' | 'columns' | 'tab' | 'iconsOnly' | 'header' | 'initiallyCollapsed'>>;

/** The most columns of `from` to `to` that leave the fewest gaps in the last row for `n` things */
export const fitColumns = (n: number, from: number, to: number): number => {
  if (n <= from) return Math.max(1, n);
  let best = to;
  for (let c = to; c >= from; c--) if ((c - (n % c)) % c < (best - (n % best)) % best) best = c;
  return best;
};

/**
 * The configuration in an arrangement; `tabs` are the names of the two tabs of `split`. Each arrangement sets the same options
 * of the top-level groups and the page, so nothing of the previous one is left. All but `dense` sort services and bookmarks
 * apart. Nested groups keep their place in their group.
 */
export function applyArrangement(cfg: Config, id: Arrangement, tabs: Record<Group['kind'], string>): Config {
  const top = childGroups(cfg.groups);
  const services = top.filter((g) => g.kind === 'service'), bookmarks = top.filter((g) => g.kind === 'bookmark');
  /* a services and a bookmarks group of the same name share one entry in the layout: both get the same, and services decide */
  const own = (g: Group) => services.some((s) => s.name === g.name);
  const size = (g: Group) => Math.max(...top.filter((x) => x.name === g.name).map((x) => Math.max(x.items.length, childGroups(cfg.groups, x.id).length)));
  const row = (g: Group, from: number, to: number): Place => ({ style: 'row', columns: fitColumns(size(g), from, to) });
  /* the number of columns only counts in a row; 3 is the default and writes nothing */
  const stack: Place = { style: 'columns', columns: 3 };
  /* full groups get a row of their own; small ones share a line, if there is another small one next to them */
  const small = (g?: Group) => !!g && size(g) <= 4;
  const mixed = (g: Group) => {
    const list = own(g) ? services : bookmarks, i = list.findIndex((x) => x.name === g.name);
    return small(g) && (small(list[i - 1]) || small(list[i + 1])) ? stack : row(g, 3, 4);
  };
  const first = (g: Group) => g.name === services[0]?.name;
  const place = (g: Group): Place => {
    switch (id) {
      case 'dense': return row(g, 4, 6);
      case 'showcase': return first(g) ? row(g, 2, 2) : stack;
      case 'split': return { ...mixed(g), ...(services.length && bookmarks.length ? { tab: tabs[own(g) ? 'service' : 'bookmark'] } : {}) };
      case 'tabs': return own(g) ? { ...row(g, 2, 2), tab: g.name } : row(g, 3, 4);
      case 'dock': return {
        ...(first(g) ? row(g, 3, 4) : stack),
        ...(own(g) ? {} : {
          iconsOnly: true, header: false,
          /* without its heading a collapsed group cannot be opened */
          ...(g.initiallyCollapsed ?? cfg.settings.groupsInitiallyCollapsed ? { initiallyCollapsed: false } : {}),
        }),
      };
    }
  };
  /* icons without a heading come from `dock`: another arrangement brings the heading back */
  const reset = (g: Group): Place => ({ tab: '', iconsOnly: false, ...(g.kind === 'bookmark' && g.iconsOnly && !own(g) ? { header: true } : {}) });
  const groups = cfg.groups.map((g) => (g.parent ? g : { ...g, ...reset(g), ...place(g) } as Group));
  const kinds = id === 'dense' ? null : id === 'dock' ? ['bookmark', 'service'] : ['service', 'bookmark'];
  const { fullWidth, maxGroupColumns, maxBookmarkGroupColumns } = DEFAULT_CONFIG.settings;
  return {
    ...cfg,
    settings: { ...cfg.settings, fullWidth, maxGroupColumns, maxBookmarkGroupColumns },
    groups: kinds ? kinds.flatMap((kind) => groups.filter((g) => g.kind === kind)) : groups,
  };
}

/** Lets the top-level groups of a kind stand next to each other: without `style: row` they no longer fill a line each */
export function groupsSideBySide(groups: Group[], kind: Group['kind']): Group[] {
  /* a services and a bookmarks group of the same name share one entry in the layout */
  const names = new Set(childGroups(groups).filter((g) => g.kind === kind).map((g) => g.name));
  return groups.map((g) => (!g.parent && g.style === 'row' && names.has(g.name) ? { ...g, style: 'columns' } as Group : g));
}
