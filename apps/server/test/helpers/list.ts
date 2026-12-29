import { CONFIG_FILES } from '@hpe/core';
import type { ConfigStore, FileInfo } from '@hpe/core';

/** Existing files known to the editor, read one after another */
export async function list(store: ConfigStore): Promise<FileInfo[]> {
  const out: FileInfo[] = [];
  for (const name of CONFIG_FILES) { const r = await store.read(name); if (r) out.push(r.info); }
  return out;
}
