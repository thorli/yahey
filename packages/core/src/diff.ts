/** Line comparison of two texts (longest common subsequence). */

export type DiffLine = { type: 'same' | 'add' | 'del'; text: string };

const splitLines = (s: string): string[] => {
  if (s === '') return [];
  const lines = s.replace(/\r\n?/g, '\n').split('\n');
  // a trailing line break does not produce an extra empty line
  if (lines[lines.length - 1] === '') lines.pop();
  return lines;
};

/**
 * Compares `before` with `after` line by line. Line endings (CRLF/LF) are not distinguished.
 * Equal beginnings and endings are cut off beforehand, which keeps the effort low for small
 * changes in large files.
 */
export function diffLines(before: string, after: string): DiffLine[] {
  const a = splitLines(before);
  const b = splitLines(after);

  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) { endA--; endB--; }

  const midA = a.slice(start, endA);
  const midB = b.slice(start, endB);
  const n = midA.length;
  const m = midB.length;

  /* shortcut: beyond this size everything between counts as replaced, the table would need too much memory */
  if (n * m > 16_000_000) {
    const rows = (type: DiffLine['type'], texts: string[]) => texts.map((text): DiffLine => ({ type, text }));
    return [...rows('same', a.slice(0, start)), ...rows('del', midA), ...rows('add', midB), ...rows('same', a.slice(endA))];
  }

  // lcs[i][j]: length of the longest common subsequence of midA[i..] and midB[j..]
  const lcs: Uint32Array[] = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      lcs[i][j] = midA[i] === midB[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
    }
  }

  const out: DiffLine[] = a.slice(0, start).map((text) => ({ type: 'same', text }));
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (midA[i] === midB[j]) { out.push({ type: 'same', text: midA[i] }); i++; j++; }
    else if (lcs[i + 1][j] >= lcs[i][j + 1]) { out.push({ type: 'del', text: midA[i] }); i++; }
    else { out.push({ type: 'add', text: midB[j] }); j++; }
  }
  while (i < n) out.push({ type: 'del', text: midA[i++] });
  while (j < m) out.push({ type: 'add', text: midB[j++] });
  for (const text of a.slice(endA)) out.push({ type: 'same', text });
  return out;
}

export interface DiffSummary { added: number; removed: number; changed: boolean }
export function summarizeDiff(lines: DiffLine[]): DiffSummary {
  const added = lines.filter((l) => l.type === 'add').length;
  const removed = lines.filter((l) => l.type === 'del').length;
  return { added, removed, changed: added + removed > 0 };
}

export type DiffBlock = { kind: 'lines'; lines: DiffLine[] } | { kind: 'skip'; count: number };

/** Collapses long unchanged sections and keeps `context` lines around each change. */
export function collapseDiff(lines: DiffLine[], context = 3): DiffBlock[] {
  const keep = new Array<boolean>(lines.length).fill(false);
  lines.forEach((l, i) => {
    if (l.type === 'same') return;
    for (let k = Math.max(0, i - context); k <= Math.min(lines.length - 1, i + context); k++) keep[k] = true;
  });
  const blocks: DiffBlock[] = [];
  let i = 0;
  while (i < lines.length) {
    let j = i;
    if (keep[i]) {
      while (j < lines.length && keep[j]) j++;
      blocks.push({ kind: 'lines', lines: lines.slice(i, j) });
    } else {
      while (j < lines.length && !keep[j]) j++;
      blocks.push({ kind: 'skip', count: j - i });
    }
    i = j;
  }
  return blocks;
}
