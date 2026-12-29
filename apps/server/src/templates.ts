import { randomUUID } from 'node:crypto';
import { queue } from '@hpe/core';
import type { OwnTemplate, SavedLook } from '@hpe/core';
import type { DataStore } from './data-store';

const FILE = 'templates.json';
const MAX = 100;

export class TemplateError extends Error {
  constructor(public readonly code: 'template-name' | 'template-limit' | 'not-found', message: string) { super(message); }
}

/** The user's own design templates, newest first. The look itself is opaque to the server, the editor checks it when applying. */
export class TemplateStore {
  private readonly inOrder = queue();
  constructor(private readonly data: DataStore) {}

  async list(): Promise<OwnTemplate[]> { return (await this.data.readJson<{ templates: OwnTemplate[] }>(FILE, { templates: [] })).templates; }

  create(name: string, look: SavedLook): Promise<OwnTemplate> {
    return this.change((all) => {
      if (all.length >= MAX) throw new TemplateError('template-limit', `No more than ${MAX} templates`);
      const made = { id: randomUUID(), name: free(all, name), look };
      return [[made, ...all], made];
    });
  }
  /** Changes only what is given */
  update(id: string, patch: { name?: string; look?: SavedLook }): Promise<OwnTemplate> {
    return this.change((all) => {
      const old = find(all, id);
      const next = { ...old, ...(patch.look && { look: patch.look }), ...(patch.name !== undefined && { name: free(all, patch.name, id) }) };
      return [all.map((x) => (x === old ? next : x)), next];
    });
  }
  remove(id: string): Promise<OwnTemplate> {
    return this.change((all) => { const old = find(all, id); return [all.filter((x) => x !== old), old]; });
  }

  private change(fn: (all: OwnTemplate[]) => [OwnTemplate[], OwnTemplate]): Promise<OwnTemplate> {
    return this.inOrder(async () => {
      const [templates, one] = fn(await this.list());
      await this.data.writeJson(FILE, { templates });
      return one;
    });
  }
}

function find(all: OwnTemplate[], id: string): OwnTemplate {
  const t = all.find((x) => x.id === id);
  if (!t) throw new TemplateError('not-found', 'The template does not exist any more');
  return t;
}
/** The trimmed name, if no other template has it */
function free(all: OwnTemplate[], name: string, self?: string): string {
  const n = name.trim();
  if (!n || all.some((x) => x.id !== self && x.name.toLowerCase() === n.toLowerCase())) throw new TemplateError('template-name', 'The name is empty or taken');
  return n;
}
