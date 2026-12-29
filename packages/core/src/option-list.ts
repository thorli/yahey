/* Options that take several values. In the model their value stays text, as the file has it: `[a, b]`, or one value without brackets. */
import { q } from './build';
import { isPlaceholder } from './catalog';

export interface ListItem { /** as in the file, with its quotation marks */ raw: string; text: string }

/** A value of a list in YAML spelling. Text that would be read as something else gets quotation marks. */
export const listItem = (text: string, isText = false): string =>
  /[,[\]{}"]/.test(text) || (isText && (/^(true|false)$/.test(text) || (text.trim() !== '' && !isNaN(Number(text))))) ? JSON.stringify(text) : q(text, true);

/** The single values of an option, null if the text is anything but a plain list (a placeholder, lists in lists, broken brackets). */
export function listItems(value: string): ListItem[] | null {
  const s = value.trim();
  if (isPlaceholder(s)) return null;
  const listed = /^\[.*\]$/.test(s);
  const inner = listed ? s.slice(1, -1) : s;
  const out: ListItem[] = [];
  for (const [, dq, sq, bare, rest] of inner.matchAll(/\s*(?:("(?:[^"\\]|\\.)*")|('(?:[^']|'')*')|([^,"'[\]{}][^,[\]{}]*)|([^,]+))\s*(?:,|$)/g)) {
    if (rest !== undefined) { if (rest.trim()) return null; continue; }
    const raw = (dq ?? sq ?? bare).trim();
    if (!raw) continue;
    let text = raw;
    try { if (dq) text = JSON.parse(dq); else if (sq) text = sq.slice(1, -1).replace(/''/g, "'"); } catch { return null; }
    out.push({ raw: listed || dq || sq ? raw : listItem(raw), text }); // without brackets the text is no YAML yet: `C:` in a list would be a mapping
  }
  return out;
}

/** Text of an option with these values. `fields` is kept without brackets, a single value that had none stays without: most widgets need a list. */
export function listText(items: ListItem[], key: string, before: string): string {
  if (!items.length) return '';
  if (key === 'fields') return items.map((x) => x.text).join(', ');
  if (items.length === 1 && before.trim() && !/^\[/.test(before.trim())) return items[0].text;
  return `[${items.map((x) => x.raw).join(', ')}]`;
}
