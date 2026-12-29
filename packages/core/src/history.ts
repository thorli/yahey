/**
 * History for undo/redo.
 *
 * Snapshots of the (immutable) state are stored, which is cheap because
 * unchanged parts stay the same objects. Changes to the same subject in quick succession
 * (e.g. typing in a field) count as one step.
 */
export class History<T> {
  private past: T[] = [];
  private future: T[] = [];
  private lastSig = '';
  private lastAt = 0;

  constructor(
    private readonly limit = 100,
    private readonly windowMs = 1000,
    private readonly now: () => number = () => Date.now(),
  ) {}

  /** Record a change from `prev` to `next`. `sig` names the subject of the change. */
  record(prev: T, sig: string): void {
    const t = this.now();
    const merge = this.past.length > 0 && sig === this.lastSig && t - this.lastAt < this.windowMs;
    if (!merge) {
      this.past.push(prev);
      if (this.past.length > this.limit) this.past.shift();
    }
    this.future = [];
    this.lastSig = sig;
    this.lastAt = t;
  }

  /** Returns the previous state (or undefined) and remembers `current` for redo. */
  undo(current: T): T | undefined {
    const prev = this.past.pop();
    if (prev === undefined) return undefined;
    this.future.push(current);
    this.breakMerge();
    return prev;
  }

  redo(current: T): T | undefined {
    const next = this.future.pop();
    if (next === undefined) return undefined;
    this.past.push(current);
    this.breakMerge();
    return next;
  }

  get canUndo(): boolean { return this.past.length > 0; }
  get canRedo(): boolean { return this.future.length > 0; }
  get undoCount(): number { return this.past.length; }

  clear(): void { this.past = []; this.future = []; this.breakMerge(); }

  /** After undo/redo the next change must not merge with the one before it. */
  private breakMerge(): void { this.lastSig = ''; this.lastAt = 0; }
}

type Obj = Record<string, unknown>;

/** Names of the elements of a list that differ between `a` and `b` ("structure" if count or order differ). */
function listSig(a: unknown, b: unknown, child?: (x: Obj, y: Obj) => string): string {
  if (!Array.isArray(a) || !Array.isArray(b)) return '';
  if (a.length !== b.length || a.some((x: Obj, i) => x?.id !== (b[i] as Obj)?.id)) return 'structure';
  const parts: string[] = [];
  a.forEach((x: Obj, i) => {
    const y = b[i] as Obj;
    if (x === y) return;
    const inner = child ? child(x, y) : '';
    parts.push(`${String(x.id)}${inner ? `(${inner})` : ''}`);
  });
  return parts.join(',');
}

/**
 * Short description of WHAT changed between two configurations: affected areas and,
 * for groups, the groups and items. The same description means: still the same subject.
 */
export function changeSignature(prev: Obj, next: Obj): string {
  const parts: string[] = [];
  for (const k of new Set([...Object.keys(prev), ...Object.keys(next)])) {
    if (prev[k] === next[k]) continue;
    if (k === 'groups') parts.push('groups:' + listSig(prev.groups, next.groups, (g, h) => listSig(g.items, h.items)));
    else if (k === 'infoWidgets') parts.push('infoWidgets:' + listSig(prev.infoWidgets, next.infoWidgets));
    else if (k === 'dockerServers') parts.push('dockerServers:' + listSig(prev.dockerServers, next.dockerServers));
    else if (k === 'proxmoxNodes') parts.push('proxmoxNodes:' + listSig(prev.proxmoxNodes, next.proxmoxNodes));
    else parts.push(k);
  }
  return parts.sort().join('|');
}
