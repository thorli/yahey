/**
 * Icon sources of homepage: load the index (application), read entries, search, build the value for the YAML.
 * The spellings follow https://gethomepage.dev/configs/services/#icons:
 *   name.png (Dashboard Icons), mdi-name, si-name, sh-name (selfh.st)
 */

export type IconSourceId = 'png' | 'mdi' | 'si' | 'sh';

export interface IconEntry {
  source: IconSourceId;
  /** key for searching and display, e.g. "sonarr" */
  key: string;
  /** value for the YAML field icon, e.g. "sonarr.png" or "mdi-server" */
  value: string;
  /** further search terms (aliases, keywords), lowercase */
  keywords: string;
}

export interface IconSource {
  id: IconSourceId;
  label: string;
  /** Address of the index file (public via jsDelivr) */
  indexUrl: string;
  parse: (json: unknown) => IconEntry[];
}

/** Allowed characters in the search field: letters, digits, hyphen, underscore. Everything else is dropped. */
export function sanitizeIconQuery(input: string): string {
  return String(input ?? '')
    .toLowerCase()
    .replace(/[\s.]+/g, '-')
    .replace(/[^a-z0-9_-]/g, '')
    .replace(/-{2,}/g, '-')
    .replace(/^-+/, '');
}

/** A complete address homepage accepts as icon: http(s)://… or a path on homepage itself like /icons/name.png. */
export const isIconAddress = (input: string): boolean => /^(https?:\/\/|\/)[^\s/]/i.test(input);

/** An icon name like sonarr.png or mdi-home, no address. homepage looks names up for icons, but not for the favicon. An .ico may be a file of homepage itself. */
export const isIconName = (input: string): boolean => /^[^/:{}]+$/.test(input.trim()) && !/\.ico$/i.test(input.trim());

/** Source and search key of an icon name: "mdi-shield-#ff0000" is "shield" of Material Design. Null for addresses and the like. */
export function parseIconName(icon: string): { source: IconSourceId; key: string } | null {
  if (!isIconName(icon)) return null;
  const base = icon.trim().split('-#')[0];
  const prefixed = /^(mdi|si|sh)-(.+)$/.exec(base);
  return { source: (prefixed?.[1] ?? 'png') as IconSourceId, key: (prefixed?.[2] ?? base).replace(/\.(png|svg|webp)$/, '') };
}

/** What the picker's search field keeps while typing: an address as it is, everything else as a search word. */
export function iconQueryInput(input: string): string {
  const raw = String(input ?? '').trim();
  return /^(https?:|\/)/i.test(raw) ? raw.replace(/\s+/g, '') : sanitizeIconQuery(raw);
}

const SI_REPLACEMENTS: Record<string, string> = { '+': 'plus', '.': 'dot', '&': 'and', đ: 'd', ħ: 'h', ı: 'i', ĸ: 'k', ŀ: 'l', ł: 'l', ß: 'ss', ŧ: 't' };
/** Simple Icons: id from the title if the index names no own "slug". */
export function simpleIconsSlug(title: string): string {
  return title
    .toLowerCase()
    .replace(/[+.&đħıĸŀłßŧ]/g, (c) => SI_REPLACEMENTS[c])
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const objs = (v: unknown): Array<Record<string, unknown>> => arr(v).filter((e): e is Record<string, unknown> => !!e && typeof e === 'object' && !Array.isArray(e));
const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const lowerWords = (...parts: unknown[]) => parts.flat().map((p) => str(p).toLowerCase()).filter(Boolean).join(' ');

export const ICON_SOURCES: IconSource[] = [
  {
    id: 'png',
    label: 'Dashboard Icons',
    indexUrl: 'https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons/tree.json',
    // { png: ["sonarr.png", …], svg: […], webp: […] }; name.png is written
    parse: (json) => arr((json as { png?: unknown })?.png)
      .map(str).filter((f) => f.endsWith('.png'))
      .map((f) => ({ source: 'png' as const, key: f.slice(0, -4), value: f, keywords: '' })),
  },
  {
    id: 'mdi',
    label: 'Material Design',
    indexUrl: 'https://cdn.jsdelivr.net/npm/@mdi/svg@latest/meta.json',
    // [{ name, aliases[], tags[] }]
    parse: (json) => objs(json).filter((e) => str(e.name))
      .map((e) => ({ source: 'mdi' as const, key: str(e.name), value: `mdi-${str(e.name)}`, keywords: lowerWords(e.aliases, e.tags) })),
  },
  {
    id: 'si',
    label: 'Simple Icons',
    indexUrl: 'https://cdn.jsdelivr.net/npm/simple-icons@latest/data/simple-icons.json',
    // [{ title, slug?, aliases? }]
    parse: (json) => objs(json).filter((e) => str(e.title))
      .map((e) => {
        const slug = str(e.slug) || simpleIconsSlug(str(e.title));
        const al = e.aliases as { aka?: unknown[]; dup?: Array<{ title?: unknown }> } | undefined;
        return { source: 'si' as const, key: slug, value: `si-${slug}`, keywords: lowerWords(e.title, al?.aka, (al?.dup || []).map((d) => d.title)) };
      }),
  },
  {
    id: 'sh',
    label: 'selfh.st',
    indexUrl: 'https://cdn.jsdelivr.net/gh/selfhst/icons@main/index.json',
    // [{ Name, Reference, PNG: "Yes", SVG: "Yes", Tags }]; sh-reference (PNG) or sh-reference.svg is written
    parse: (json) => objs(json).filter((e) => str(e.Reference))
      .map((e) => {
        const ref = str(e.Reference);
        const png = str(e.PNG) === 'Yes';
        return { source: 'sh' as const, key: ref, value: png ? `sh-${ref}` : `sh-${ref}.svg`, keywords: lowerWords(e.Name, str(e.Tags).split(',')) };
      }),
  },
];

/**
 * Searches the entries. Ranking: exact match, start, word start, contains, keyword.
 * An empty search returns nothing (the UI then shows a hint).
 */
export function searchIcons(entries: readonly IconEntry[], query: string, limit = 96): { items: IconEntry[]; total: number } {
  const q = sanitizeIconQuery(query);
  if (!q) return { items: [], total: 0 };
  const scored: Array<{ e: IconEntry; s: number }> = [];
  for (const e of entries) {
    const k = e.key.toLowerCase();
    let s = -1;
    if (k === q) s = 0;
    else if (k.startsWith(q)) s = 1;
    else if (k.split(/[-_]/).some((w) => w.startsWith(q))) s = 2;
    else if (k.includes(q)) s = 3;
    else if (e.keywords.includes(q)) s = 4;
    if (s >= 0) scored.push({ e, s });
  }
  const order: Record<IconSourceId, number> = { png: 0, sh: 1, si: 2, mdi: 3 };
  scored.sort((a, b) => a.s - b.s || a.e.key.length - b.e.key.length || order[a.e.source] - order[b.e.source] || a.e.key.localeCompare(b.e.key));
  return { items: scored.slice(0, limit).map((x) => x.e), total: scored.length };
}
