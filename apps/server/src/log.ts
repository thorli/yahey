import type { FastifyBaseLogger } from 'fastify';

/* Levels and line format as in homepage, so that both logs read the same. */
export const LOG_LEVELS = ['error', 'warn', 'info', 'debug'] as const;
export type LogLevel = (typeof LOG_LEVELS)[number];
export const LOG_PARTS = ['server', 'http', 'auth', 'publish', 'connection', 'catalog'] as const;
export type LogPart = (typeof LOG_PARTS)[number];
/** Chosen in the app: one level for all and exceptions per part. What is missing follows HPE_LOG_LEVEL. */
export interface LogChoice { level?: LogLevel; parts?: Partial<Record<LogPart, LogLevel>> }
export interface LogEntry { /** ms since 1970 */ t: number; level: string; part: string; msg: string }
/** So many entries are kept for the log page, in memory only */
export const LOG_KEEP = 1000;

export const isLogLevel = (v: unknown): v is LogLevel => LOG_LEVELS.includes(v as LogLevel);

/** What the parts of the server use. The second form is the one Fastify and errors with a stack need. */
export interface Logger extends Record<LogLevel, (first: unknown, msg?: string) => void> {}
export const SILENT: Logger = { error() {}, warn() {}, info() {}, debug() {} };

/** Addresses and error texts come from outside: a line break in them must not look like a new entry */
const oneLine = (s: string) => s.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ').slice(0, 2000);

export const formatLine = (level: LogLevel, part: LogPart, msg: string, time = new Date()) => `[${time.toISOString()}] ${level}: <${part}> ${oneLine(msg)}`;

/** JSON and YAML parsers quote the text they stumble over, and that can be a key */
const reasonOf = (e: Error) => (/^(SyntaxError|YAML)/.test(e.name) ? `${e.name}, damaged data` : e.message);

/** Only the message and an error are written. Fastify also hands over request and reply, they stay out. */
function textOf(first: unknown, msg?: string): { msg: string; stack?: string } {
  if (typeof first === 'string') return { msg: first };
  const err = first instanceof Error ? first : (first as { err?: unknown } | null)?.err;
  if (!(err instanceof Error)) return { msg: msg ?? '' };
  // every line of the stack is indented and cleaned, a new entry always starts with "["
  const stack = (err.stack ?? '').split('\n').filter((l) => /^\s+at /.test(l)).map((l) => `\n    ${oneLine(l.trim())}`).join('');
  return { msg: msg ? `${msg}: ${reasonOf(err)}` : reasonOf(err), stack };
}

export class Log {
  private choice: LogChoice = {};
  private readonly kept: LogEntry[] = [];
  /** `level` comes from HPE_LOG_LEVEL and applies until the app chooses one */
  constructor(private readonly sink: (line: string) => void, readonly level: LogLevel = 'info') {}

  choose(choice: LogChoice): void { this.choice = choice; }
  entries(): LogEntry[] { return [...this.kept]; }

  private write(level: LogLevel, part: LogPart, first: unknown, msg?: string): void {
    const limit = this.choice.parts?.[part] ?? this.choice.level ?? this.level;
    if (LOG_LEVELS.indexOf(level) > LOG_LEVELS.indexOf(limit)) return; // asked every time: the level can change while running
    const t = textOf(first, msg);
    const now = new Date();
    this.sink(formatLine(level, part, t.msg, now) + (t.stack ?? ''));
    this.kept.push({ t: now.getTime(), level, part, msg: oneLine(t.msg) + (t.stack ?? '') });
    if (this.kept.length > LOG_KEEP) this.kept.shift();
  }

  part(name: LogPart): Logger {
    const at = (level: LogLevel) => (first: unknown, msg?: string) => this.write(level, name, first, msg);
    return { error: at('error'), warn: at('warn'), info: at('info'), debug: at('debug') };
  }

  /** The same in the shape Fastify asks for */
  forFastify(name: LogPart): FastifyBaseLogger {
    const l = this.part(name);
    const logger = { ...l, fatal: l.error, trace: SILENT.debug, silent: SILENT.debug, level: 'debug', child: () => logger };
    return logger as unknown as FastifyBaseLogger;
  }
}
