import { parse, parseDocument, stringify, YAMLParseError } from 'yaml';

/** Spelling for normalized YAML (comparison, blocks in the model): four spaces, no line wraps, empty values empty */
export const YAML_OUT = { indent: 4, lineWidth: 0, nullStr: '', minContentWidth: 0, aliasDuplicateObjects: false } as const;

/** YAML error with line number so that nobody has to search for the place */
function readableError(e: unknown): unknown {
  if (e instanceof YAMLParseError) {
    return new Error(e.message.split('\n')[0].replace(/:$/, '')); // ends with "at line 3, column 5"
  }
  return e;
}

/**
 * Reads YAML into data: anchors and merge keys resolved, mappings as Map (order and key kind are
 * preserved), multi-line texts joined into one line and reported (joined), because the model only
 * knows single-line values. Comments are lost, the original text stays in the configuration (raw).
 *
 * Invalid YAML (also duplicate keys, multiple documents) leads to an error with a line number,
 * instead of being silently misread. Empty files result in null.
 */
export function readYaml(text: string): { data: unknown; joined: string[] } {
  let data: unknown;
  try {
    const doc = parseDocument(text.replace(/^\uFEFF/, ''), { merge: true }); // Windows editors put a byte order mark first
    if (doc.errors.length) throw doc.errors[0];
    data = doc.toJS({ mapAsMap: true });
  } catch (e) {
    throw readableError(e);
  }
  const joined: string[] = [];
  const walk = (v: unknown, path: string[]): unknown => {
    if (typeof v === 'string' && v.includes('\n')) {
      joined.push(path.filter((x) => x !== '').join(' › '));
      return v.replace(/\s*\n\s*/g, ' ').trim();
    }
    if (Array.isArray(v)) return v.map((x) => walk(x, path));
    if (v instanceof Map) return new Map([...v].map(([k, x]) => [k, walk(x, [...path, String(k)])]));
    return v;
  };
  return { data: walk(data, []), joined };
}

export interface HomepageProblem { code: 'control' | 'tag' | 'list' | 'entry' | 'group' | 'group-entry' | 'bookmark'; params: Record<string, string> }

/**
 * What homepage would fail on although the YAML itself can be read, undefined if nothing. Its parser is stricter than ours,
 * and a group without a list ends in a dashboard without any services.
 * The text for `code` is `problem.<code>` in the language files.
 */
export function homepageProblem(fileName: string, text: string): HomepageProblem | undefined {
  const problem = (code: HomepageProblem['code'], params: Record<string, string> = {}): HomepageProblem => ({ code, params });
  const odd = /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x84\x86-\x9f\ufffe\uffff]/.exec(text);
  if (odd) return problem('control', { line: String(text.slice(0, odd.index).split('\n').length) });
  const doc = parseDocument(text.replace(/^\uFEFF/, ''), { merge: true });
  const tag = doc.warnings.find((w) => w.code === 'TAG_RESOLVE_FAILED');
  if (tag) return problem('tag', { reason: tag.message.split('\n')[0].replace(/:$/, '') });
  if (!['services.yaml', 'bookmarks.yaml', 'widgets.yaml'].includes(fileName)) return undefined;
  const data: unknown = doc.toJS();
  if (!data) return undefined;
  const isMap = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
  if (!Array.isArray(data)) return problem('list');
  if (!data.every(isMap)) return problem('entry');
  if (fileName === 'widgets.yaml') return undefined;
  const check = (name: string, entries: unknown): HomepageProblem | undefined => {
    if (!Array.isArray(entries)) return problem('group', { name });
    for (const e of entries) {
      if (!isMap(e)) return problem('group-entry', { name });
      const [n, v] = Object.entries(e)[0] ?? ['', null];
      if (fileName === 'bookmarks.yaml' && !Array.isArray(v)) return problem('bookmark', { name: n });
      if (fileName === 'services.yaml' && Array.isArray(v)) { const inside = check(n, v); if (inside) return inside; }
    }
    return undefined;
  };
  for (const g of data) { const [n, v] = Object.entries(g)[0] ?? ['', null]; const p = check(n, v); if (p) return p; }
  return undefined;
}

/**
 * Text for comparing two versions of the same file: YAML is normalized so that comments,
 * quotes and indentation produce no differences. Other files (CSS, JS) stay unchanged.
 * If the YAML is invalid, the original text is compared.
 */
export function comparableText(fileName: string, text: string): string {
  if (!isYamlName(fileName)) return text;
  try {
    const { data } = readYaml(text);
    return data == null ? '' : stringify(data, YAML_OUT);
  } catch {
    return text;
  }
}

/** true for the YAML files of the configuration (.yaml and .yml); CSS and JS are not */
export const isYamlName = (fileName: string): boolean => /\.ya?ml$/i.test(fileName);

/** true if the YAML file contains nothing: empty, only comments or an empty list/mapping */
export function isEmptyYaml(text: string): boolean {
  try {
    const d = parse(text);
    if (d === null || d === undefined) return true;
    if (Array.isArray(d)) return d.length === 0;
    return typeof d === 'object' && Object.keys(d as object).length === 0;
  } catch {
    return false;
  }
}
