import * as Y from 'yaml';
import { parse, parseDocument } from 'yaml';

/**
 * Writer that keeps comments.
 *
 * The editor generates files from its model (`build.ts`). The model knows neither comments nor
 * unknown keys. So that none of that is lost on publishing, the generated file is not what gets
 * written, instead the ORIGINAL file is changed in a targeted way (three-way merge):
 *
 *   orig = file on the server (with comments)
 *   base = what the editor generated from the model when it read orig (cfg.snap)
 *   gen  = what the editor generates from the model now
 *
 * Only what differs between base and gen is carried over into orig. Everything else is preserved
 * byte for byte: comments, blank lines, quotes, indentation, unknown keys
 * and commented-out sections. Text from gen is inserted (`build.ts` determines the spelling).
 * Only what was in base is deleted. Entries with a comment above them keep it when moved,
 * also into another group (see findMoves).
 */

/** A node of the yaml library, read untyped on purpose: orig, base and gen may hold different kinds at the same place */
type N = any;
interface Edit { start: number; end: number; text: string }
export interface PatchResult { text: string; preserved: boolean }
/** Ids of the entries in base and gen, see entryIds */
export interface PatchIds { base: string[][]; gen: string[][] }

/* yaml type guards without type narrowing: the nodes are deliberately read untyped here */
const isAlias = (n: unknown): boolean => Y.isAlias(n);
const isMap = (n: unknown): boolean => Y.isMap(n);
const isPair = (n: unknown): boolean => Y.isPair(n);
const isScalar = (n: unknown): boolean => Y.isScalar(n);
const isSeq = (n: unknown): boolean => Y.isSeq(n);

/** Signal: this value cannot be changed in a targeted way, the parent replaces it as a whole */
class Replace extends Error {}

/** `text` is worked out when it is needed: a moved group can contain entries that moved as well */
interface Move { start: number; end: number; text: () => string }

interface Ctx {
  ot: string; bt: string; gt: string;
  /** Entries that changed their group: their place in gt with the text from ot, and their nodes in base and gen */
  moves: Move[]; moved: Set<N>;
  /** Entries whose id is known, with the id if it exists in base and gen, otherwise null (deleted, new or imported) */
  ids: Map<N, string | null>;
  /** A value was replaced as a whole that held keys the editor does not know */
  lost: boolean;
  /** The layout of settings.yaml in gen */
  layout: N;
  /** The original file */
  od: Y.Document;
}

/** All keys anywhere in the nodes */
function keysIn(...nodes: N[]): Set<string> {
  const keys = new Set<string>();
  for (const n of nodes) if (n) Y.visit(n, { Pair: (_, p) => { keys.add(String(p.key)); } });
  return keys;
}
/** Before `o` is replaced as a whole: note if that drops keys which neither base nor gen know */
function noteLoss(c: Ctx, o: N, b: N, g: N): void {
  const known = keysIn(b, g);
  if ([...keysIn(o)].some((k) => !known.has(k))) c.lost = true;
}

/* ------------------------------------------------------------------ Text helpers */

const lineStart = (t: string, p: number) => t.lastIndexOf('\n', p - 1) + 1;
const lineEnd = (t: string, p: number) => { const i = t.indexOf('\n', p); return i < 0 ? t.length : i + 1; };
const rtrim = (t: string, p: number) => { while (p > 0 && /\s/.test(t[p - 1])) p--; return p; };
const col = (t: string, p: number) => p - lineStart(t, p);
const inline = (t: string, p: number) => /\S/.test(t.slice(lineStart(t, p), p));

function applyEdits(text: string, edits: Edit[], lo = 0, hi = text.length): string {
  let s = text.slice(lo, hi);
  for (const e of [...edits].sort((a, b) => b.start - a.start)) s = s.slice(0, e.start - lo) + e.text + s.slice(e.end - lo);
  return s;
}

/** Section of gen for inserting. Entries moved here from another group come from the original file, with everything gen does not know */
function genText(c: Ctx, lo: number, hi: number): string {
  const inside = c.moves.filter((m) => m.start >= lo && m.end <= hi);
  const outer = inside.filter((m) => !inside.some((x) => x !== m && x.start <= m.start && x.end >= m.end)); // the text of the outer one contains the inner ones
  return applyEdits(c.gt, outer.map((m) => ({ start: m.start, end: m.end, text: m.text() })), lo, hi);
}

/** Shift following lines by `delta` columns (the first line stays, it is already in place) */
function shiftLines(text: string, delta: number): string {
  if (!delta) return text;
  return text.split('\n').map((l, i) => {
    if (i === 0 || !l.trim()) return l;
    if (delta > 0) return ' '.repeat(delta) + l;
    const lead = l.match(/^ */)![0].length;
    return l.slice(Math.min(lead, -delta));
  }).join('\n');
}

/* ------------------------------------------------------------------ Node helpers */

const kindOf = (n: N) => (isMap(n) ? 'map' : isSeq(n) ? 'seq' : isAlias(n) ? 'alias' : 'scalar');

/** Comparable form of a node: spelling (quotes, number/text) does not matter, order does */
function plain(n: N): unknown {
  if (n == null) return '';
  if (isPair(n)) return [plain(n.key), plain(n.value)];
  if (isAlias(n)) return { alias: n.source };
  if (isScalar(n)) return n.value == null ? '' : String(n.value);
  if (isSeq(n)) return { s: n.items.map(plain) };
  if (isMap(n)) return { m: n.items.map(plain) };
  return String(n);
}
const same = (a: N, b: N) => JSON.stringify(plain(a)) === JSON.stringify(plain(b));

/** No content: `Name:` or `[]` */
const isEmpty = (n: N) => n == null || (isScalar(n) && n.value == null) || ((isMap(n) || isSeq(n)) && !n.items.length);
const isBlock = (n: N) => (isMap(n) || isSeq(n)) && !n.flow && n.items.length > 0;

/** Id of an entry by which it is found again between the versions */
function ident(e: N): string {
  if (isPair(e)) return 'k:' + String(e.key?.value ?? '');
  if (isMap(e)) {
    if (e.items.length === 1) return 'k:' + String(e.items[0].key?.value ?? '');
    const ty = e.items.find((p: N) => p.key?.value === 'type');
    if (ty) return 't:' + String(ty.value?.value ?? '');
    return '#';
  }
  if (isScalar(e)) return 's:' + String(e.value ?? '');
  return '#';
}

/**
 * Mapping a[i] -> index in b, same name in order. `ids` (only between base and gen): entries with an id in both versions belong
 * together, whatever their name, and among the others with the same name those with the same content come first.
 */
function match(a: N[], b: N[], ids?: Ctx['ids']): (number | null)[] {
  const pools = new Map<string, number[]>();
  const byId = new Map<string, number>();
  b.forEach((e, i) => { const id = ids?.get(e); if (id) { byId.set(id, i); return; } const k = ident(e); (pools.get(k) ?? pools.set(k, []).get(k)!).push(i); });
  const names = a.map((e) => (ids?.get(e) ? null : ident(e)));
  const out = a.map((e) => byId.get(ids?.get(e) ?? '') ?? null);
  if (ids) a.forEach((e, i) => {
    const pool = names[i] === null ? undefined : pools.get(names[i]!);
    if (!pool || (pool.length < 2 && names.indexOf(names[i]) === names.lastIndexOf(names[i]))) return;
    const at = pool.findIndex((j) => same(e, b[j]));
    if (at >= 0) out[i] = pool.splice(at, 1)[0];
  });
  return out.map((x, i) => x ?? (names[i] === null ? null : pools.get(names[i]!)?.shift() ?? null));
}

function pairColon(t: string, p: N): number {
  return t.indexOf(':', p.key.range[1]);
}

/* Start/end of an entry (content, without the indentation before it) */
function eStart(t: string, e: N): number {
  if (isPair(e)) return e.key.range[0];
  let p = e.range[0] - 1;
  while (p >= 0 && /\s/.test(t[p])) p--;
  return t[p] === '-' ? p : e.range[0];
}
function eEnd(t: string, e: N): number {
  const min = isPair(e) ? pairColon(t, e) + 1 : e.range[0];
  let end = rtrim(t, isPair(e) ? Math.max(e.value?.range[1] ?? 0, min) : e.range[1]);
  /* a block also spans the comment lines after it; those not indented deeper than the entry belong to what follows */
  const own = col(t, eStart(t, e));
  for (let ls = lineStart(t, end); ls > min; ls = lineStart(t, end)) {
    const lead = /^ *(?=#)/.exec(t.slice(ls, end));
    if (!lead || lead[0].length > own) break;
    end = rtrim(t, ls);
  }
  return end;
}

/** Start of an entry's section: comment lines directly above it belong to it (except for the first) */
function chunkStart(t: string, es: N[], i: number): number {
  const s = eStart(t, es[i]);
  if (inline(t, s)) return s;
  let ls = lineStart(t, s);
  if (i === 0) return ls;
  const limit = lineEnd(t, eEnd(t, es[i - 1]));
  while (ls > limit) {
    const ps = lineStart(t, ls - 1);
    if (ps >= limit && /^\s*#/.test(t.slice(ps, ls))) ls = ps; else break;
  }
  return ls;
}
const chunkEnd = (t: string, es: N[], i: number) => (i < es.length - 1 ? chunkStart(t, es, i + 1) : lineEnd(t, eEnd(t, es[i])));

/** Separate a section into text and following blank lines (the last line break stays with the text) */
function splitGap(chunk: string): { body: string; gap: string } {
  const m = chunk.match(/\n(?:[ \t]*\n)+$/);
  const body = m ? chunk.slice(0, chunk.length - m[0].length + 1) : chunk;
  return { body, gap: chunk.slice(body.length) };
}

/* ------------------------------------------------------------------ Comparison */

function diffNode(c: Ctx, o: N, b: N, g: N): Edit[] {
  const ko = kindOf(o); const kg = kindOf(g);
  if (ko === 'scalar' && kg === 'scalar' && kindOf(b) === 'scalar') {
    return [{ start: o.range[0], end: rtrim(c.ot, o.range[1]), text: c.gt.slice(g.range[0], rtrim(c.gt, g.range[1])) }];
  }
  /* A text that looks like a list or mapping ('[Home]') is written bare by the generator. In the file it stays a text */
  if (ko === 'scalar' && typeof o.value === 'string' && o.value && b?.flow && g?.flow) {
    return [{ start: o.range[0], end: rtrim(c.ot, o.range[1]), text: JSON.stringify(c.gt.slice(g.range[0], rtrim(c.gt, g.range[1]))) }];
  }
  /* Bookmarks: mapping in the file, list with a mapping in the generated text */
  if (ko === 'map' && kg === 'seq' && g.items.length === 1 && isMap(g.items[0]) && kindOf(b) === 'seq' && b.items.length === 1 && isMap(b.items[0])) {
    return diffNode(c, o, b.items[0], g.items[0]);
  }
  /* Nothing known before or after the change: what only the file has (unknown keys, a nested group) still has to stay */
  const fits = (n: N) => isEmpty(n) || kindOf(n) === ko;
  if (!isBlock(o) || !fits(b) || !fits(g) || g?.flow && !isEmpty(g)) { noteLoss(c, o, b, g); throw new Replace(); }
  return reconcile(c, o, isEmpty(b) ? { items: [] } : b, isEmpty(g) ? { items: [] } : g);
}

function replaceTail(c: Ctx, po: N, pg: N): Edit {
  let start = pairColon(c.ot, po) + 1;
  const end = eEnd(c.ot, po);
  const gs = pairColon(c.gt, pg) + 1;
  const ge = pg.value && pg.value.range[1] > gs ? rtrim(c.gt, pg.value.range[1]) : gs;
  const comment = c.ot.slice(start).match(/^[ \t]+#[^\r\n]*/); // `Name:   # comment` stays if the new value begins on the next line
  if (comment && !/^[^\n]*\S/.test(c.gt.slice(gs, ge))) start += comment[0].length;
  return { start, end: Math.max(start, end), text: shiftLines(genText(c, gs, ge), col(c.ot, po.key.range[0]) - col(c.gt, pg.key.range[0])) };
}

function replaceItem(c: Ctx, o: N, g: N): Edit {
  const gs = g.range[0];
  return { start: o.range[0], end: eEnd(c.ot, o), text: shiftLines(genText(c, gs, rtrim(c.gt, g.range[1])), col(c.ot, o.range[0]) - col(c.gt, gs)) };
}

/** Changes of an entry present in both versions */
function diffEntry(c: Ctx, o: N, b: N, g: N): Edit[] {
  if (isPair(o)) {
    const out: Edit[] = [];
    if (String(o.key?.value) !== String(g.key?.value)) out.push({ start: o.key.range[0], end: o.key.range[1], text: c.gt.slice(g.key.range[0], g.key.range[1]) });
    if (!same(b.value, g.value)) {
      try {
        if (!o.value) throw new Replace();
        out.push(...diffNode(c, o.value, b.value, g.value));
      } catch (e) {
        if (!(e instanceof Replace)) throw e;
        out.push(replaceTail(c, o, g));
      }
    }
    return out;
  }
  if (same(b, g)) return [];
  try { return diffNode(c, o, b, g); } catch (e) {
    if (!(e instanceof Replace)) throw e;
    return [replaceItem(c, o, g)];
  }
}

/** Indices (in a) of the longest increasing subsequence */
function longestIncreasing(a: number[]): number[] {
  const len: number[] = []; const from: number[] = [];
  let best = -1;
  a.forEach((v, i) => {
    len[i] = 1; from[i] = -1;
    for (let j = 0; j < i; j++) if (a[j] < v && len[j] + 1 > len[i]) { len[i] = len[j] + 1; from[i] = j; }
    if (best < 0 || len[i] > len[best]) best = i;
  });
  const out: number[] = [];
  for (let k = best; k >= 0; k = from[k]) out.unshift(k);
  return out;
}

/** Content of a `- Name: …` entry or of a key without its name, null if there is none to recognise it by */
function valueId(e: N): string | null {
  const v = isPair(e) ? e.value : valueOf(e);
  return isBlock(v) ? JSON.stringify(plain(v)) : null;
}

/** Mapping gen -> base, including renamed entries. Entries that changed their group have no partner here. */
function pairUp(c: Ctx, B: N[], G: N[], skip: (ge: N) => boolean = () => false): (number | null)[] {
  const gb = match(G, B, c.ids);
  const usedB = new Set(gb);
  let lg = G.map((_, i) => i).filter((i) => gb[i] === null && !c.moved.has(G[i]) && !c.ids.get(G[i]) && !skip(G[i]));
  let lb = B.map((_, i) => i).filter((i) => !usedB.has(i) && !c.moved.has(B[i]) && !c.ids.get(B[i]));
  /* renamed: same content under another name */
  lg = lg.filter((gi) => {
    const id = valueId(G[gi]);
    const bi = id === null ? undefined : lb.find((i) => valueId(B[i]) === id);
    if (bi === undefined) return true;
    gb[gi] = bi; lb = lb.filter((i) => i !== bi);
    return false;
  });
  /* renamed and changed: leftover entries on each side, same count, same order. A guess, so not where the ids say they are new */
  if (lg.length === lb.length && !lg.some((i) => c.ids.has(G[i]))) lg.forEach((gi, k) => { gb[gi] = lb[k]; });
  return gb;
}

/** Value of a `- Name: value` entry */
const valueOf = (e: N): N => (isMap(e) && e.items.length === 1 ? e.items[0].value : null);
/** Entries of a group in the file, empty if it has none or is written in one line */
const itemsIn = (e: N): N[] => (isSeq(valueOf(e)) && isBlock(valueOf(e)) ? valueOf(e).items : []);
/** Entries of a group in base or gen, null if it is no group. A bookmark is a list too, but one of plain values */
function entriesOf(e: N): N[] | null {
  const v = valueOf(e);
  if (!isSeq(v)) return null;
  return v.items.every((x: N) => isMap(x) && x.items.length === 1 && !(isScalar(x.items[0].value) && x.items[0].value.value != null)) ? v.items : null;
}

/** Groups in the `layout` of settings.yaml, null if there is none. In base and gen only groups have a mapping or nothing as value */
const layoutOf = (n: N): N => (isMap(n) ? n.items.find((p: N) => ident(p) === 'k:layout')?.value ?? null : null);
const groupsOf = (n: N): N[] => (isMap(n) ? n.items.filter((p: N) => isMap(p.value) || isEmpty(p.value)) : []);

/** Assign the ids to the nodes. If they do not fit the text, none are used. */
function linkIds(b: N, g: N, ids: PatchIds): Ctx['ids'] {
  const flat = (e: N): N[] => [e, ...(isPair(e) ? groupsOf(e.value) : entriesOf(e) ?? []).flatMap(flat)];
  const rows = (n: N, list: string[][]): [N, string][] | null => {
    const nodes: N[][] = (isSeq(n) ? n.items : groupsOf(layoutOf(n))).map(flat);
    if (nodes.length !== list.length || nodes.some((r, i) => list[i].length !== r.length)) return null;
    return nodes.flatMap((r, i) => r.map((e, k): [N, string] => [e, list[i][k]]));
  };
  const rb = rows(b, ids.base); const rg = rows(g, ids.gen);
  if (!rb || !rg) return new Map();
  const inB = new Set(rb.map(([, id]) => id)); const inG = new Set(rg.map(([, id]) => id));
  return new Map([...rb, ...rg].map(([e, id]) => [e, inB.has(id) && inG.has(id) ? id : null]));
}

/**
 * Entries (services, bookmarks, nested groups) that changed their group. `reconcile` only compares within one group, there they
 * look like deleted here and new there, and the new one would come from gen without its comments and unknown keys.
 */
function findMoves(c: Ctx, o: N, b: N, g: N): void {
  if (![o, b, g].every((n) => isSeq(n) && isBlock(n))) return;
  /* what an entry is recognised by: its id; without one the name, then the content (moved and renamed) */
  const keysOf = (e: N): (string | null)[] => {
    const id = c.ids.get(e); const kind = entriesOf(e) ? 'g' : 'i';
    return id ? [id, null, null] : [null, kind + ident(e), valueId(e) && kind + valueId(e)];
  };
  /* from: the group in base it belongs to, null if that group is new. O/oi: its place in the file, og: the old group there,
     emptied: nothing known is left in it */
  interface Fresh { ge: N; from: N; keys: (string | null)[] }
  interface Lost { be: N; from: N; keys: (string | null)[]; O: N[]; oi: number; og: N; emptied: boolean }
  let lost: Lost[] = []; let fresh: Fresh[] = [];
  const gain = (ge: N, from: N): void => {
    fresh.push({ ge, from, keys: keysOf(ge) });
    entriesOf(ge)?.forEach((x) => gain(x, null));
  };
  const lose = (be: N, from: N, O: N[], oi: number, og: N, emptied: boolean): void => {
    lost.push({ be, from, keys: keysOf(be), O, oi, og, emptied });
    const B = entriesOf(be) ?? []; const inside = itemsIn(O[oi]);
    match(B, inside).forEach((k, i) => { if (k !== null) lose(B[i], be, inside, k, O[oi], true); });
  };
  const compare = (og: N, O: N[], from: N, B: N[], G: N[], gb: (number | null)[]): void => {
    match(B, O).forEach((oi, i) => {
      const gi = gb.indexOf(i);
      if (gi >= 0) inside(oi === null ? null : O[oi], B[i], G[gi]);
      else if (oi !== null) lose(B[i], from, O, oi, og, !G.length);
    });
    G.forEach((ge, i) => { if (gb[i] === null) gain(ge, from); });
  };
  const inside = (oe: N, be: N, ge: N): void => {
    const B = entriesOf(be) ?? []; const G = entriesOf(ge) ?? [];
    compare(oe, oe ? itemsIn(oe) : [], be, B, G, match(G, B, c.ids));
  };
  compare(null, o.items, b, b.items, g.items, pairUp(c, b.items, g.items));

  const nextPair = (): [Fresh, Lost] | null => {
    for (const k of [0, 1, 2]) for (const f of fresh) {
      const hits = f.keys[k] === null ? [] : lost.filter((l) => l.keys[k] === f.keys[k]);
      if (hits.length) return [f, hits.find((h) => h.from === f.from) ?? hits[0]];
    }
    return null;
  };
  const within = (e: N, outer: N) => e.range[0] >= outer.range[0] && e.range[1] <= outer.range[1];
  const found: { ge: N; l: Lost }[] = [];
  for (let p = nextPair(); p; p = nextPair()) {
    const [f, l] = p;
    fresh = fresh.filter((x) => !within(x.ge, f.ge)); lost = lost.filter((x) => !within(x.be, l.be));
    if (l.from !== f.from) found.push({ ge: f.ge, l }); // otherwise a rename, see pairUp
    inside(l.O[l.oi], l.be, f.ge); // what a group contains is compared anew with its partner
  }

  c.moves = found.map(({ ge, l: { be, O, oi, og, emptied } }): Move => {
    const start = eStart(c.gt, ge);
    let text: string | undefined;
    return { start, end: eEnd(c.gt, ge), text: () => {
      if (text !== undefined) return text;
      /* The comment above the first entry stays with the group, unless nothing of the group is left */
      const all = og && emptied && O.every((_, i) => [...found.map((x) => x.l), ...lost].some((l) => l.O === O && l.oi === i)); // moved or deleted
      const from = oi === 0 && all ? lineEnd(c.ot, pairColon(c.ot, og.items[0])) : chunkStart(c.ot, O, oi);
      const chunk = splitGap(applyEdits(c.ot, same(be, ge) ? [] : diffEntry(c, O[oi], be, ge), from, chunkEnd(c.ot, O, oi))).body.trim();
      return (text = shiftLines(chunk, col(c.gt, start) - col(c.ot, eStart(c.ot, O[oi]))));
    } };
  });
  found.forEach(({ ge, l }) => { c.moved.add(ge); c.moved.add(l.be); });
}

/** The same for the groups in the layout: those nested somewhere else than before take their unknown keys and comments along */
function findLayoutMoves(c: Ctx, o: N, b: N, g: N): void {
  interface At { e: N; from: string | null | undefined; O: N[]; oi: number }
  const inBase = new Map<string, At>();
  /* the file is walked along with base, by name */
  const walk = (bn: N, on: N, from: string | null): void => groupsOf(bn).forEach((e) => {
    const O: N[] = isBlock(on) ? on.items : []; const id = c.ids.get(e);
    const oi = O.findIndex((x) => ident(x) === ident(e));
    if (id && oi >= 0) inBase.set(id, { e, from, O, oi });
    walk(e.value, oi >= 0 ? O[oi].value : null, id ?? null);
  });
  walk(layoutOf(b), layoutOf(o), '');
  const visit = (gn: N, to: string | null): void => groupsOf(gn).forEach((ge) => {
    const id = c.ids.get(ge); const at = id ? inBase.get(id) : undefined;
    if (at && at.from !== to) {
      const { e: be, O, oi } = at; const start = eStart(c.gt, ge);
      c.moved.add(ge); c.moved.add(be);
      c.moves.push({ start, end: eEnd(c.gt, ge), text: () => {
        const chunk = splitGap(applyEdits(c.ot, diffEntry(c, O[oi], be, ge), chunkStart(c.ot, O, oi), chunkEnd(c.ot, O, oi))).body.trim();
        return shiftLines(chunk, col(c.gt, start) - col(c.ot, eStart(c.ot, O[oi])));
      } });
    }
    visit(ge.value, id ?? null);
  });
  visit(layoutOf(g), '');
}

/** homepage also takes the layout as a list (`- Media:`). The mapping it means is the same text without the dashes. */
function layoutAsMap(t: string): string {
  const list = layoutOf(parseDocument(t).contents);
  if (!isSeq(list) || !list.items.every((e: N) => isMap(e) && e.items.length === 1)) return t;
  let out = t;
  for (const e of list.items) {
    const dash = eStart(t, e);
    if (dash >= e.range[0]) return t; // a flow list or a comment in between
    out = `${out.slice(0, dash)} ${out.slice(dash + 1)}`;
  }
  return parseDocument(out).errors.length ? t : out;
}

/** Keys that a merge (`<<: *a`) brings into the mapping */
function inherited(doc: Y.Document, o: N): string[] {
  return o.items.filter((e: N) => isPair(e) && e.key?.value === '<<')
    .flatMap((e: N) => (isSeq(e.value) ? e.value.items : [e.value]).map((n: N) => (isAlias(n) ? n.resolve(doc) : n)).filter(isMap))
    .flatMap((m: N) => [...m.items.map((e: N) => String(e.key?.value)), ...inherited(doc, m)]);
}

/** `clear`: a key that a merge (`<<: *a`) brings in, emptied here */
interface Fin { o?: number; g?: number; clear?: string }

function reconcile(c: Ctx, o: N, b: N, g: N): Edit[] {
  const O: N[] = o.items; const B: N[] = b.items; const G: N[] = g.items;
  const bo = match(B, O);
  /* a bookmark is recognised by its values: with a new address the only entry is still the same one */
  if (isSeq(o) && O.length === 1 && B.length === 1 && isMap(O[0]) && isMap(B[0]) && B[0].items.some((p: N) => p.key?.value === 'href')) bo[0] = 0;
  const changed = (be: N) => !G.some((ge) => same(be, ge));
  /* Not the shape the generator writes: once such an entry is changed, it would end up in the file twice: two names under one dash, or both widget and widgets */
  const stray = isSeq(o)
    ? B.some((be, i) => bo[i] === null && isMap(be) && changed(be) && O.some((oe) => isMap(oe) && oe.items.length > 1 && oe.items.some((p: N) => ident(p) === ident(be))))
    : ['widget', 'widgets'].every((k) => O.some((oe) => isPair(oe) && String(oe.key?.value) === k)) && B.some((be) => isPair(be) && /^widgets?$/.test(String(be.key?.value)) && changed(be));
  if (stray) { c.lost = true; throw new Replace(); }
  /* a bookmark with its fields as separate list items, one mapping for the generator */
  if (isSeq(o) && O.length > 1 && B.length === 1 && G.length === 1 && isMap(B[0]) && bo[0] === null) { noteLoss(c, o, b, g); throw new Replace(); }

  /* A key the file has but the generator left out so far (a default such as `fullWidth: false`): once gen sets it, it is changed in place */
  const usedO = new Set(bo.filter((x): x is number => x !== null));
  const inFile = (ge: N) => (isPair(ge) ? O.findIndex((oe, oi) => !usedO.has(oi) && isPair(oe) && ident(oe) === ident(ge)) : -1);
  const gb = pairUp(c, B, G, (ge) => inFile(ge) >= 0);

  /* The starting point is the order of the file (not that of the generator, which may differ).
     Only entries whose order changed between base and gen are applied. */
  const gO: (number | null)[] = G.map((_, gi) => (gb[gi] === null ? null : bo[gb[gi]!]));
  const keptG = G.map((_, gi) => gi).filter((gi) => gO[gi] !== null);
  const stable = longestIncreasing(keptG.map((gi) => gb[gi]!)).map((k) => keptG[k]);
  const stableSet = new Set(stable);
  const droppedO = new Set<number>();
  B.forEach((_, bi) => { if (!gb.includes(bi) && bo[bi] !== null) droppedO.add(bo[bi]!); });
  const gOfO = new Map<number, number>();
  stable.forEach((gi) => gOfO.set(gO[gi]!, gi));
  const finals: Fin[] = [];
  O.forEach((_, oi) => { if (droppedO.has(oi)) return; if (gOfO.has(oi)) finals.push({ o: oi, g: gOfO.get(oi) }); else if (!G.some((__, gi) => gO[gi] === oi)) finals.push({ o: oi }); });
  /* the last group of the layout whose place would be wrong if it came with the missing ones: listed, new, changed, or now before one it used to follow */
  let lastListed = -1; let least = Infinity;
  if (g === c.layout) for (let k = G.length - 1; k >= 0 && lastListed < 0; k--) {
    const bi = gb[k];
    if (gO[k] !== null || bi === null || !same(B[bi], G[k]) || least < bi) lastListed = k;
    else least = bi;
  }
  let prev = -1;
  G.forEach((ge, gi) => {
    if (stableSet.has(gi)) { prev = finals.findIndex((f) => f.g === gi); return; }
    const bi = gb[gi];
    const oi = gO[gi];
    let fin: Fin;
    if (oi !== null) fin = { o: oi, g: gi };
    /* Never present in the file and unchanged. In the layout the order counts, and groups missing there come last:
       one that stands before a listed, changed or overtaken group has to be written too */
    else if (bi !== null && same(B[bi], ge) && !(g === c.layout && gi <= lastListed)) return;
    else {
      const at = bi === null ? finals.findIndex((f) => f.g === undefined && f.o === inFile(ge)) : -1;
      if (at >= 0) { finals[at].g = gi; prev = at; return; }
      fin = { g: gi };
    }
    finals.splice(prev + 1, 0, fin);
    prev += 1;
  });

  const merged = inherited(c.od, o);
  if (merged.length) B.forEach((be) => {
    if (!isPair(be) || !merged.includes(String(be.key.value)) || G.some((ge) => ident(ge) === ident(be))) return;
    if (!isScalar(be.value)) { noteLoss(c, o, b, g); throw new Replace(); }
    finals.push({ clear: `${be.key.value}: ""\n` });
  });
  if (!finals.length) throw new Replace();

  const edits = (f: Fin): Edit[] => {
    if (f.o === undefined || f.g === undefined) return [];
    const bi = gb[f.g];
    if (bi === null) { // key from the file without a base partner, see inFile
      noteLoss(c, O[f.o].value, null, G[f.g].value);
      return [replaceTail(c, O[f.o], G[f.g])];
    }
    const be = B[bi];
    if (isPair(O[f.o]) ? same(be, G[f.g]) && String(O[f.o].key?.value) === String(G[f.g].key?.value) : same(be, G[f.g])) return [];
    return diffEntry(c, O[f.o], be, G[f.g]);
  };

  const inOrder = finals.length === O.length && finals.every((f, i) => f.o === i);
  if (inOrder) return finals.flatMap(edits);

  /* Rebuild: assemble sections (with their comments) in the new order */
  const cs = O.map((_, i) => chunkStart(c.ot, O, i));
  const ce = O.map((_, i) => chunkEnd(c.ot, O, i));
  const origCol = col(c.ot, eStart(c.ot, O[0]));
  const inline0 = inline(c.ot, eStart(c.ot, O[0]));
  const gaps: string[] = [];
  O.forEach((_, i) => { if (i < O.length - 1) gaps.push(splitGap(c.ot.slice(cs[i], ce[i])).gap); });
  if (!gaps.length) G.forEach((_, i) => { if (i < G.length - 1) gaps.push(splitGap(c.gt.slice(chunkStart(c.gt, G, i), chunkEnd(c.gt, G, i))).gap); });
  /* In a list and where every entry is set apart, the spacing goes by position. Keys stand in sections: the blank lines stay where a section
     begins, also when its first keys go. A new key adds none. */
  const sections = isMap(o) && O.length > 1 && gaps.some((x) => !x);
  const gapAt = (p: number) => {
    if (!sections) return gaps.length ? gaps[Math.min(p, gaps.length - 1)] : '';
    const next = finals[p + 1].o;
    if (!next) return '';
    const last = finals.slice(0, p + 1).findLast((f) => f.o !== undefined)?.o ?? 0;
    return gaps.slice(last < next ? last : next - 1, next).reduce((x, y) => (y.length > x.length ? y : x), '');
  };

  const bodies = finals.map((f) => {
    let text: string;
    if (f.clear) text = f.clear;
    else if (f.o !== undefined) {
      text = splitGap(applyEdits(c.ot, edits(f), cs[f.o], ce[f.o])).body;
    } else {
      const ge = G[f.g!];
      const s = eStart(c.gt, ge);
      text = shiftLines(genText(c, s, lineEnd(c.gt, eEnd(c.gt, ge))), origCol - col(c.gt, s));
    }
    text = text.replace(/^[ \t]+/, '');
    return text.endsWith('\n') ? text : text + '\n';
  });
  let out = '';
  bodies.forEach((body, p) => {
    out += (p === 0 && inline0 ? '' : ' '.repeat(origCol)) + body;
    if (p < bodies.length - 1) out += gapAt(p);
  });
  const start = cs[0]; const end = ce[O.length - 1];
  if (!c.ot.slice(start, end).endsWith('\n') && out.endsWith('\n')) out = out.slice(0, -1);
  return [{ start, end, text: out }];
}

/**
 * Safety net: what of `want` (the generated text) is not in `have` (the result)? Each miss as key and value. Extra content
 * in `have` (unknown keys of the original file) is allowed.
 * Not checked, because the file may differ there without harm: the order of lists (the patch keeps the file's order),
 * keys the generator writes without a value (`Name:` in the layout, a group it cannot read), line breaks in texts
 * (the model joins multi-line texts into one line), a bookmark as a mapping, and a text that looks like a list or mapping.
 */
const oneLine = (v: unknown) => String(v ?? '').replace(/\s*\n\s*/g, ' ').trim();
function missing(have: unknown, want: unknown, key = ''): string[] {
  if (want == null || (have == null && Array.isArray(want) && !want.length)) return []; // an empty group is `[]` or nothing
  const miss = () => [`${key}: ${JSON.stringify(want)}`];
  if (typeof want === 'object' && typeof have === 'string') try { have = parse(have); } catch { return miss(); }
  if (Array.isArray(want)) {
    if (want.length === 1 && have && typeof have === 'object' && !Array.isArray(have)) return missing(have, want[0], key);
    if (!Array.isArray(have)) return miss();
    const free = [...have];
    const name = (v: unknown) => (v && typeof v === 'object' ? Object.keys(v)[0] : undefined);
    const take = (fits: (h: unknown, w: unknown) => boolean) => (w: unknown) => { const i = free.findIndex((h) => fits(h, w)); if (i >= 0) free.splice(i, 1); return i < 0; };
    /* the same name first: an entry without a value (`S:`) would be content with any other */
    const open = want.filter(take((h, w) => name(h) === name(w) && !missing(h, w).length)).filter(take((h, w) => !missing(h, w).length));
    /* what is left is compared with the entry of the same name, or else the next one: that names the place inside it */
    return open.flatMap((w) => { const i = free.findIndex((h) => name(h) === name(w)); return missing(free.splice(Math.max(i, 0), 1)[0], w, key); });
  }
  if (typeof want === 'object') {
    if (have != null && (typeof have !== 'object' || Array.isArray(have))) return miss();
    return Object.entries(want as Record<string, unknown>).flatMap(([k, v]) => missing((have as Record<string, unknown> | null | undefined)?.[k], v, k));
  }
  return oneLine(have) === oneLine(want) ? [] : miss();
}
/** Is all of `gen` in the result? What the file already spelled differently before the change (`was` against `base`) is no loss */
function covers(have: unknown, gen: unknown, was: unknown, base: unknown): boolean {
  const known = missing(was, base);
  return missing(have, gen).every((m) => { const i = known.indexOf(m); if (i >= 0) known.splice(i, 1); return i >= 0; });
}

/* ------------------------------------------------------------------ Entry point */

/**
 * Applies the change `base` -> `gen` to `orig` (see the header comment).
 * With `ids` renamed and moved entries are recognised for certain, without them (older drafts) by name and content.
 * `preserved` is false if something of orig is lost: gen comes back unchanged, or a value with unknown keys was replaced as a whole.
 */
export function patchYaml(orig: string, base: string, gen: string, ids?: PatchIds): PatchResult {
  if (base === gen) return { text: orig, preserved: true }; // also for a file that cannot be read
  /* the parser must not see a byte order mark, and the patch counts on plain line ends. Both come back afterwards */
  const text = orig.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  const r = patchText(text, base, gen, ids);
  if (r.text === text) return { ...r, text: orig };
  if (r.text === gen && !r.preserved) return r;
  return { ...r, text: (orig.startsWith('\uFEFF') ? '\uFEFF' : '') + (orig.includes('\r\n') ? r.text.replace(/\r?\n/g, '\r\n') : r.text) };
}
function patchText(orig: string, base: string, gen: string, ids?: PatchIds): PatchResult {
  const fallback: PatchResult = { text: gen, preserved: false };
  const od = parseDocument(orig); const bd = parseDocument(base); const gd = parseDocument(gen);
  if (gd.errors.length || bd.errors.length) return fallback;
  if (od.errors.length || od.warnings.some((w) => w.code === 'MULTIPLE_DOCS')) return fallback;
  if (same(bd.contents, gd.contents)) return { text: orig, preserved: true };
  if (!bd.contents || !gd.contents || !orig.trim()) return fallback;
  if (isSeq(layoutOf(od.contents)) && !same(layoutOf(bd.contents), layoutOf(gd.contents))) {
    const asMap = layoutAsMap(orig);
    if (asMap !== orig) return patchText(asMap, base, gen, ids);
  }

  const c: Ctx = { ot: orig, bt: base, gt: gen, moves: [], moved: new Set(), lost: false, layout: layoutOf(gd.contents), od, ids: ids ? linkIds(bd.contents, gd.contents, ids) : new Map() };
  let edits: Edit[];
  if (plain(od.contents) === '') { // only comments: the content goes below them
    const g = gd.contents as N;
    edits = [{ start: orig.length, end: orig.length, text: (orig.endsWith('\n') ? '' : '\n') + genText(c, g.range[0], rtrim(gen, g.range[1])) + '\n' }];
  } else try {
    findMoves(c, od.contents, bd.contents, gd.contents);
    findLayoutMoves(c, od.contents, bd.contents, gd.contents);
    edits = diffNode(c, od.contents, bd.contents, gd.contents);
  } catch (e) {
    if (!(e instanceof Replace)) return fallback;
    const o = od.contents as N; const g = gd.contents as N;
    edits = [{ start: o.range[0], end: rtrim(orig, o.range[1]), text: genText(c, g.range[0], rtrim(gen, g.range[1])) }];
  }
  const text = applyEdits(orig, edits);
  if (parseDocument(text).errors.length) return fallback;
  try {
    const read = (t: string) => {
      const d = parse(t, { merge: true });
      if (Array.isArray(d?.layout)) d.layout = Object.assign({}, ...d.layout);
      return d;
    };
    if (!covers(read(text), parse(gen), read(orig), parse(base))) return fallback;
  } catch { return fallback; }
  return { text, preserved: !c.lost };
}
