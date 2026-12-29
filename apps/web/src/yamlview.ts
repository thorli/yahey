import { comparableText, diffLines, isYamlName, patchYaml, summarizeDiff } from '@hpe/core';
import type { DiffLine, PatchIds } from '@hpe/core';

/** Views of the YAML tab: original text, result of the publication, raw output of the generator */
export type YamlView = 'raw' | 'result' | 'gen';
export type YamlViewMode = YamlView | 'auto';

export interface ViewFacts {
  /** Original text from the import is available */
  hasRaw: boolean;
  /** State of the generator at import time (basis for the targeted change) is known */
  hasSnap: boolean;
  /** unchanged since the import */
  untouched: boolean;
  yaml: boolean;
  /** edited as text, also possible for a file that does not exist yet */
  edited?: boolean;
}

/** The result can only be shown if the original file and the baseline exist and it is YAML. */
export const canShowResult = (f: ViewFacts) => f.yaml && (f.hasRaw || !!f.edited) && f.hasSnap;

/**
 * Which view applies. "auto" shows the original as long as nothing was changed, afterwards the result of the
 * publication (this is how the file gets written) and, without an original, the generator output.
 * A choice that is not possible falls back to the next best view.
 * allowGen = false (no debug mode): the raw generator output is only shown if there is no other view.
 */
export function resolveView(mode: YamlViewMode, f: ViewFacts, allowGen = true): YamlView {
  const result = canShowResult(f);
  const auto = (): YamlView => (f.hasRaw && f.untouched ? 'raw' : result ? 'result' : 'gen');
  if (mode === 'raw') return f.hasRaw ? 'raw' : result ? 'result' : 'gen';
  if (mode === 'result') return result ? 'result' : 'gen';
  if (mode === 'gen') return allowGen ? 'gen' : auto();
  return auto();
}

export interface Published {
  text: string;
  /** false: the original file cannot be changed in a targeted way, the generated text is written (comments are lost). */
  preserved: boolean;
}

/** Exactly what would be written to the file on publishing (same call as on the server). */
export function publishedText(raw: string, snap: string, generated: string, ids?: PatchIds): Published {
  const r = patchYaml(raw, snap, generated, ids);
  return { text: r.text, preserved: r.preserved };
}

export interface FileDiff {
  lines: DiffLine[];
  /** true: exactly the change to the original file (as on publishing); otherwise a normalized comparison */
  exact: boolean;
  published: Published | null;
  added: number;
  removed: number;
  changed: boolean;
}

/**
 * Difference of a file against the imported original text, computed once for the YAML tab, the Changes tab
 * and the marker in the file selection. With a known baseline the comparison shows exactly the change to the
 * original file (YAML). Otherwise it compares normalized: comments and spelling do not count, only data, and a
 * difference only in key order is not a change. Without original text there is nothing to compare (null).
 * `edited` is the text edited by hand, the changes of the forms go on top of it.
 */
export function fileDiff(name: string, raw: string | undefined, snap: string | undefined, generated: string, ids?: PatchIds, edited?: string): FileDiff | null {
  if (!raw && edited === undefined) return null;
  const published = isYamlName(name) && snap !== undefined ? publishedText(edited ?? raw ?? '', snap, generated, ids) : null;
  const lines = published ? diffLines(raw ?? '', published.text) : diffLines(comparableText(name, raw ?? ''), comparableText(name, generated));
  const sum = summarizeDiff(lines);
  return { lines, exact: published !== null, published, added: sum.added, removed: sum.removed, changed: sum.changed };
}
