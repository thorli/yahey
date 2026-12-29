import { describe, expect, it } from 'vitest';
import { moveTab, newGroup, renameTab, tabsOf } from '../src';
import type { Group } from '../src';

const g = (id: string, tab: string, parent?: string) => ({ ...newGroup(id), id, tab, parent }) as Group;
const groups = [g('a', 'Apps'), g('x', 'Old', 'a'), g('b', 'Infra'), g('n', ''), g('c', 'Apps'), g('d', 'Links')];
const ids = (list: Group[]) => list.map((x) => x.id).join('');

describe('tabs', () => {
  it('come in the order of their first group, nested groups do not count', () => expect(tabsOf(groups)).toEqual(['Apps', 'Infra', 'Links']));

  it('are renamed in every group, an existing name merges both, an empty one dissolves the tab', () => {
    expect(tabsOf(renameTab(groups, 'Apps', 'Tools'))).toEqual(['Tools', 'Infra', 'Links']);
    expect(renameTab(groups, 'Apps', 'Infra').map((x) => x.tab)).toEqual(['Infra', 'Old', 'Infra', '', 'Infra', 'Links']);
    expect(tabsOf(renameTab(groups, 'Apps', ''))).toEqual(['Infra', 'Links']);
  });

  it('are reordered through their groups; groups without a tab and nested ones keep their place', () => {
    const r = moveTab(groups, 'Links', 0);
    expect(tabsOf(r)).toEqual(['Links', 'Apps', 'Infra']);
    expect(ids(r)).toBe('dxancb');
    expect(ids(moveTab(groups, 'Apps', 2))).toBe('bxdnac');
  });
});
