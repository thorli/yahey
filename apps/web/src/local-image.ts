// Pictures in homepage's own folders: addresses and file names (without UI).
import { isImageName } from '@hpe/core';
import type { Config, ImageKind } from '@hpe/core';

export type ImageDirs = Record<ImageKind, string>;

/* Pictures replaced or deleted since the page was loaded: a new address, otherwise the browser goes on showing the old picture */
const changed = new Map<string, number>();
export const imageChanged = (path: string): void => { changed.set(path, (changed.get(path) ?? 0) + 1); };

/** Where the editor's server shows a path like /icons/a.png, null if it cannot (other path, folder not set) */
export function localImageUrl(value: string, dirs: ImageDirs): string | null {
  const m = /^\/(icons|images)\/([^/]+)$/.exec(value.trim());
  return m && dirs[m[1] as ImageKind] && isImageName(m[2]) ? `/api/images/${m[1]}/${encodeURIComponent(m[2])}${changed.has(m[0]) ? `?v=${changed.get(m[0])}` : ''}` : null;
}

/** File name for an uploaded picture: lower case without spaces and special characters; null if it is not a picture */
export function fileNameFor(original: string): string | null {
  const dot = original.lastIndexOf('.');
  const stem = original.slice(0, Math.max(dot, 0)).toLowerCase().replace(/ß/g, 'ss').normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9._-]+/g, '-').replace(/^[^a-z0-9]+|-+$/g, '').slice(0, 80);
  const name = `${stem || 'image'}${original.slice(dot).toLowerCase()}`;
  return dot >= 0 && isImageName(name) ? name : null;
}

/** What uses the picture: names of entries and groups, or the option or file. `live`: only the published files still use it, not the draft */
export function imageUses(cfg: Config, path: string): { names: string[]; live: boolean } {
  const plain = (v: string) => { try { return decodeURIComponent(v.trim()); } catch { return v.trim(); } };
  /* also as a full address: http://homepage:3000/icons/a.png */
  const is = (v: string | undefined) => { const p = v ? plain(v) : ''; return p === path || (/^https?:\/\//i.test(p) && p.replace(/[?#].*$/, '').endsWith(path)); };
  const names = [
    ...cfg.groups.flatMap((g) => [g, ...g.items]).filter((x) => is(x.icon)).map((x) => x.name || '–'),
    ...(is(cfg.settings.favicon) ? ['favicon'] : []), ...(is(cfg.background.image) ? ['background'] : []),
    ...cfg.infoWidgets.filter((w) => w.fields.some(([, v]) => is(v))).map((w) => w.type),
    ...(cfg.customCss.includes(path) ? ['custom.css'] : []), ...(cfg.customJs.includes(path) ? ['custom.js'] : []),
  ];
  return { names: [...new Set(names)], live: !names.length && Object.values(cfg.raw).some((text) => text?.includes(path)) };
}

/** Same kind of picture, so that the file can keep its name */
export function sameType(a: string, b: string): boolean {
  const ext = (n: string) => n.slice(n.lastIndexOf('.') + 1).toLowerCase().replace('jpeg', 'jpg');
  return ext(a) === ext(b);
}
