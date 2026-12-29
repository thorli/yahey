import { describe, expect, it } from 'vitest';
import { applyEditedText, applyImportBatch, buildAll, emptyConfig, changeEnd, entryAt, itemsOf, workingText } from '../src';
import type { Config, Group } from '../src';
import { t } from './helpers';

const SERVICES = '# my services\n- Media:\n    - Sonarr:\n        href: http://a   # link\n        app: x\n';
const SETTINGS = '# look\ntitle: Home   # title\nlayout:\n  Media:\n    tab: One\n    columns: 5\n    icon: mdi-tv\n';
const load = (files: Record<string, string>) => applyImportBatch(emptyConfig(), Object.entries(files).map(([name, text]) => ({ name, text })), t).cfg;
const text = (cfg: Config, name: string) => workingText(cfg, name, (buildAll(cfg) as Record<string, string>)[name]);
const both = () => load({ 'services.yaml': SERVICES, 'settings.yaml': SETTINGS });
const item = (cfg: Config) => (cfg.groups[0] as Extract<Group, { kind: 'service' }>).items[0];
const edit = (cfg: Config, name: string, source: string) => {
  const r = applyEditedText(cfg, name, source, t);
  expect(r.error).toBeNull();
  return r.cfg;
};

describe('applyEditedText', () => {
  it('a changed href arrives in the model, the live text stays, the edited text is kept word for word', () => {
    const next = SERVICES.replace('http://a', 'http://b').replace('# my', '# our');
    const cfg = edit(both(), 'services.yaml', next);
    expect(item(cfg).href).toBe('http://b');
    expect(cfg.raw['services.yaml']).toBe(SERVICES);
    expect(cfg.edited).toEqual({ 'services.yaml': next });
    expect(text(cfg, 'services.yaml')).toBe(next);
  });

  it('a removed key is gone from the model', () => {
    expect(edit(both(), 'settings.yaml', SETTINGS.replace(/title:.*\n/, '')).settings.title).toBe('');
  });

  it('editing services.yaml keeps tab, columns and icon from settings.yaml', () => {
    const cfg = edit(both(), 'services.yaml', SERVICES.replace('http://a', 'http://b'));
    expect(cfg.groups[0]).toMatchObject({ tab: 'One', columns: 5, icon: 'mdi-tv' });
    expect(text(cfg, 'settings.yaml')).toBe(SETTINGS);
  });

  it('pending form changes in other files survive', () => {
    const cfg = both(); cfg.settings.title = 'New'; cfg.customCss = 'a {}';
    const next = edit(cfg, 'services.yaml', SERVICES.replace('http://a', 'http://b'));
    expect(text(next, 'settings.yaml')).toBe(SETTINGS.replace('Home', 'New'));
    expect(next.customCss).toBe('a {}');
  });

  it('a form change after a text edit keeps the new comments', () => {
    const cfg = edit(both(), 'services.yaml', SERVICES.replace('# link', '# new comment'));
    item(cfg).href = 'http://c';
    expect(text(cfg, 'services.yaml')).toBe(SERVICES.replace('http://a', 'http://c').replace('# link', '# new comment'));
  });

  it('text edited back to the live text leaves nothing behind', () => {
    const cfg = edit(edit(both(), 'services.yaml', SERVICES + '# x\n'), 'services.yaml', SERVICES);
    expect(cfg.edited).toEqual({});
  });

  it('invalid YAML is refused with the line number', () => {
    const cfg = both();
    const r = applyEditedText(cfg, 'services.yaml', SERVICES + '  - broken: [\n', t);
    expect(r.error).toMatch(/line [67]/);
    expect(r.cfg).toBe(cfg);
    expect(applyEditedText(cfg, 'services.yaml', 'title: x\n', t).error).toBeTruthy();
  });

  it.each(['services.yaml', 'bookmarks.yaml', 'widgets.yaml'])('emptying %s with [] is allowed', (name) => {
    const cfg = load({ 'services.yaml': SERVICES, 'bookmarks.yaml': '- L:\n    - A:\n        - href: http://x\n', 'widgets.yaml': '- search:\n    provider: google\n' });
    const next = edit(cfg, name, '[]\n');
    expect(text(next, name)).toBe('[]\n');
    expect([next.groups.filter((g) => g.kind === 'service').length, next.groups.filter((g) => g.kind === 'bookmark').length, next.infoWidgets.length])
      .toEqual([name === 'services.yaml' ? 0 : 1, name === 'bookmarks.yaml' ? 0 : 1, name === 'widgets.yaml' ? 0 : 1]);
  });

  it('editing settings.yaml leaves an unreadable services.yaml untouched', () => {
    const broken = '- Media: [\n';
    const cfg = edit(load({ 'services.yaml': broken, 'settings.yaml': SETTINGS }), 'settings.yaml', SETTINGS.replace('Home', 'New'));
    expect(text(cfg, 'services.yaml')).toBe(broken);
    expect(Object.keys(cfg.edited!)).toEqual(['settings.yaml']);
  });

  it('an unreadable file can be opened and repaired', () => {
    const broken = '- Media: [\n';
    const cfg = load({ 'services.yaml': broken, 'settings.yaml': SETTINGS });
    expect(text(cfg, 'services.yaml')).toBe(broken);
    expect(edit(cfg, 'services.yaml', SERVICES).groups[0]).toMatchObject({ name: 'Media', tab: 'One' });
  });

  it('files that do not exist are not created', () => {
    const cfg = edit(load({ 'services.yaml': SERVICES }), 'services.yaml', SERVICES + '# x\n');
    /* settings.yaml counts as new as soon as there are groups, also without an edit: the layout names them */
    expect(Object.keys(cfg.edited!)).toEqual(['services.yaml', 'settings.yaml']);
    expect(edit(emptyConfig(), 'widgets.yaml', '\n').edited).not.toHaveProperty('widgets.yaml');
  });

  it('a file with Windows line ends keeps them, a text field only knows \\n', () => {
    const crlf = SERVICES.replace(/\n/g, '\r\n');
    const cfg = edit(load({ 'services.yaml': crlf }), 'services.yaml', SERVICES + '# x\n');
    expect(text(cfg, 'services.yaml')).toBe(crlf + '# x\r\n');
  });

  it('CSS and JS only change the text in the model', () => {
    const cfg = edit(both(), 'custom.css', 'a {}\n');
    expect([cfg.customCss, cfg.edited]).toEqual(['a {}\n', undefined]);
  });

  it('a pending change that makes another file unreadable is reported instead of emptying the dashboard', () => {
    const cfg = load({ 'services.yaml': SERVICES, 'settings.yaml': SETTINGS + 'providers:\n  finnhub: a\n' });
    cfg.providers.push(['finnhub', 'b']);
    const r = applyEditedText(cfg, 'services.yaml', SERVICES + '# x\n', t);
    expect(r.error).toContain('settings.yaml');
    expect(r.cfg).toBe(cfg);
  });

  it('files that do not depend on each other are left alone: ids, unfinished rows and pending form changes', () => {
    const cfg = load({ 'services.yaml': SERVICES, 'widgets.yaml': '- search:\n    provider: google\n' });
    item(cfg).href = 'http://b';
    cfg.proxmoxNodes.push({ ...load({ 'proxmox.yaml': 'pve:\n  url: u\n' }).proxmoxNodes[0], name: '' });
    const next = edit(cfg, 'widgets.yaml', '- search:\n    provider: duckduckgo\n');
    expect(Object.keys(next.edited!)).toEqual(['widgets.yaml']);
    expect(next.groups).toBe(cfg.groups);
    expect(next.snapIds!['services.yaml']).toEqual(cfg.snapIds!['services.yaml']);
    expect(next.proxmoxNodes).toHaveLength(1);
    expect(text(next, 'services.yaml')).toBe(SERVICES.replace('http://a', 'http://b'));
    cfg.providers.push(['', 'secret']);
    expect(edit(cfg, 'services.yaml', SERVICES + '# x\n').providers).toEqual([['', 'secret']]);
  });

  it('a widget without a type stays without one, TYPE is only the placeholder in the file', () => {
    const cfg = load({ 'services.yaml': SERVICES + '        widget:\n          type: sonarr\n          url: http://a\n' });
    item(cfg).widgets[0].type = '';
    const next = edit(cfg, 'services.yaml', text(cfg, 'services.yaml') + '# x\n');
    expect(item(next).widgets[0].type).toBe('');
  });
});

describe('ids and position after editing as text', () => {
  const FILE = '- Media:\n    - Sonarr:\n        href: http://a\n    - Radarr:\n        href: http://r\n    - Inner:\n        - Deep:\n            href: http://d\n- Tools:\n    - Sonarr:\n        href: http://t\n';
  const files = () => load({ 'services.yaml': FILE, 'bookmarks.yaml': '- Dev:\n    - Git:\n        - href: http://g\n', 'widgets.yaml': '- search:\n    provider: google\n- datetime:\n    text_size: xl\n', 'settings.yaml': 'title: x\nlayout:\n  Media:\n    columns: 5\n    Inner:\n      columns: 2\n  Dev:\n    columns: 3\n' });
  const idOf = (cfg: Config, ...names: string[]) => {
    const all = cfg.groups.flatMap((g) => [{ id: g.id, name: g.name, group: g.name }, ...g.items.map((i) => ({ id: i.id, name: i.name, group: g.name }))]);
    return all.find((x) => x.group === names[0] && x.name === (names[1] ?? names[0]))!.id;
  };

  it('entries keep their ids, also nested ones and when others are added, moved or removed', () => {
    const was = files();
    const now = edit(was, 'services.yaml', '- New:\n    - A:\n        href: http://n\n' + FILE.replace(/    - Radarr:\n.*\n/, '').replace('http://a', 'http://b'));
    for (const path of [['Media'], ['Media', 'Sonarr'], ['Inner'], ['Inner', 'Deep'], ['Tools', 'Sonarr'], ['Dev', 'Git']]) expect(idOf(now, ...path)).toBe(idOf(was, ...path));
    expect(now.groups.find((g) => g.name === 'Inner')!.parent).toBe(idOf(was, 'Media'));
    const ids = now.groups.flatMap((g) => [g.id, ...g.items.map((i) => i.id)]);
    expect(new Set(ids).size).toBe(ids.length);
    expect(edit(was, 'widgets.yaml', '- datetime:\n    text_size: sm\n').infoWidgets[0].id).toBe(was.infoWidgets[1].id);
  });

  it('a form change after the text edit still only touches its own line', () => {
    const source = FILE.replace('http://a', 'http://b   # mine');
    const now = edit(files(), 'services.yaml', source);
    now.groups[0].items[1].href = 'http://changed';
    expect(text(now, 'services.yaml')).toBe(source.replace('http://r', 'http://changed'));
  });

  it('two entries of one name do not share an id', () => {
    const now = edit(load({ 'services.yaml': SERVICES }), 'services.yaml', SERVICES + '    - Sonarr:\n        href: http://z\n');
    expect(new Set(now.groups[0].items.map((i) => i.id)).size).toBe(2);
  });

  it('finds the entry a change was made in', () => {
    const cfg = files();
    const at = (name: string, needle: string) => entryAt(cfg, name, text(cfg, name), text(cfg, name).indexOf(needle));
    expect(at('services.yaml', '://r')).toEqual({ groupId: idOf(cfg, 'Media'), itemId: idOf(cfg, 'Media', 'Radarr') });
    expect(at('services.yaml', '://t')).toEqual({ groupId: idOf(cfg, 'Tools'), itemId: idOf(cfg, 'Tools', 'Sonarr') });
    expect(at('services.yaml', '://d')).toEqual({ groupId: idOf(cfg, 'Inner'), itemId: idOf(cfg, 'Inner', 'Deep') });
    expect(at('services.yaml', 'edia')).toEqual({ groupId: idOf(cfg, 'Media'), itemId: null });
    expect(at('bookmarks.yaml', '://g')).toEqual({ groupId: idOf(cfg, 'Dev'), itemId: idOf(cfg, 'Dev', 'Git') });
    expect(at('settings.yaml', '2')).toEqual({ groupId: idOf(cfg, 'Inner'), itemId: null });
    expect(at('settings.yaml', '3')).toEqual({ groupId: idOf(cfg, 'Dev'), itemId: null });
    expect(at('settings.yaml', 'x')).toBeNull();
    expect(at('widgets.yaml', 'xl')).toEqual({ infoId: cfg.infoWidgets[1].id });
    expect(entryAt(cfg, 'custom.css', 'a {}', 2)).toBeNull();
    expect(entryAt(cfg, 'services.yaml', '# top\n' + FILE, 3)).toBeNull();
  });

  it('changeEnd: typed, deleted, appended, replaced, same letter again', () => {
    expect([['abc', 'abXc'], ['abc', 'ac'], ['abc', 'abcd'], ['abc', 'ab'], ['abc', 'aXYc'], ['aa', 'aaa'], ['', 'ab'], ['ab', '']].map(([a, b]) => changeEnd(a, b))).toEqual([2, 1, 3, 2, 2, 2, 1, 0]);
  });

  it('an entry pasted in one go is found itself, not the one above', () => {
    const added = '    - New:\n        href: http://n\n';
    for (const next of [FILE + added, FILE.replace('    - Radarr', added + '    - Radarr')]) {
      const now = edit(files(), 'services.yaml', next);
      expect(entryAt(now, 'services.yaml', next, changeEnd(FILE, next))).toMatchObject({ itemId: now.groups.flatMap((g) => itemsOf(g)).find((i) => i.name === 'New')!.id });
    }
  });
});
