import type { LogEntry } from './log';

const START = /^\[(\d{4}-\d\d-\d\dT[\d:.]+Z)\] (\w+): (?:<([^>]*)> )?(.*)$/;

/* homepage writes some addresses and answers in full. Hides what is recognisable: logins in addresses,
   name=value and "name": "value" with a telling name. A key in the path of an address is not found. */
const NAME = '(?:api[-_]?key|key|token|passw(?:or)?d|passwd|pwd|pass|secret|auth|sid|session)\\w{0,20}';
const LOGIN = /(:\/\/)[^\s/@]{1,300}@/g;
const PARAM = new RegExp(`(${NAME}=)[^\\s"'&,;)}]+`, 'gi');
const QUOTED = new RegExp(`(${NAME}["']?\\s{0,3}:\\s{0,3})(?:"[^"\n]*"|'[^'\n]*')`, 'gi');
const HEADER = /((?:authorization|cookie)["']?\s{0,3}[:=]\s{0,3})[^\n]+/gi;
export const maskSecrets = (s: string) => s.replace(LOGIN, '$1***@').replace(HEADER, '$1***').replace(PARAM, '$1***').replace(QUOTED, '$1"***"');

/** Splits homepage's log into entries, oldest first. Lines without a time belong to the entry before; what comes before the first one was cut off. */
export function parseHomepageLog(text: string): LogEntry[] {
  const out: Array<Omit<LogEntry, 'msg'> & { lines: string[] }> = [];
  for (const line of text.split(/\r?\n/)) {
    const m = START.exec(line);
    if (m) out.push({ t: Date.parse(m[1]), level: m[2], part: m[3] ?? '', lines: [m[4]] });
    else if (line.trim()) out.at(-1)?.lines.push(line);
  }
  return out.map(({ lines, ...e }) => ({ ...e, msg: maskSecrets(lines.join('\n')) }));
}
