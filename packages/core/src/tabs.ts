/** Tabs exist only as a value of the top-level groups, homepage shows them in the order of these groups. */
import { arrayMove } from './reorder';
import type { Group } from './types';

const hasTab = (g: Group): boolean => !g.parent && !!g.tab;

/** Names of the tabs in the order homepage shows them */
export const tabsOf = (groups: readonly Group[]): string[] => [...new Set(groups.filter(hasTab).map((g) => g.tab))];

/** An existing name as `to` merges both tabs, an empty one takes the groups out of the tab */
export const renameTab = (groups: readonly Group[], from: string, to: string): Group[] =>
  groups.map((g) => (hasTab(g) && g.tab === from ? { ...g, tab: to } : g));

/** Reorder the groups so that the tab ends up at `toIndex`. Groups of one tab keep their order, all others their place. */
export function moveTab(groups: readonly Group[], tab: string, toIndex: number): Group[] {
  const tabs = tabsOf(groups);
  const sorted = arrayMove(tabs, tabs.indexOf(tab), toIndex).flatMap((x) => groups.filter((g) => hasTab(g) && g.tab === x));
  let k = 0;
  return groups.map((g) => (hasTab(g) ? sorted[k++] : g));
}
