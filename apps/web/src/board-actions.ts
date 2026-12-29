// Add, duplicate and delete for groups and items. Shared by the structure tree and the preview;
// each caller adds its own follow-up (which panel opens, which node expands).
import type { Bookmark, Group, GroupKind, Service } from '@hpe/core';
import { NEW_HREF, cloneGroup, cloneItem, groupTree, hiddenGroups, itemsOf, insertAfter, moveItems, newBookmark, newGroup, newService, removeItems, uniqueName } from '@hpe/core';
import { useEditor, useT } from './context';
import { useSync } from './sync';
import { useConfirm } from './ui';

export function useBoardActions() {
  const t = useT();
  const ask = useConfirm();
  const sync = useSync();
  const { cfg, setGroups, patchGroup, selected, setSelected, reset } = useEditor();
  const confirmDelete = (message: string) => ask({ title: t("confirm.title"), message, confirmLabel: t("confirm.delete"), cancelLabel: t("confirm.cancel") });

  return {
    /** Drop all changes: back to the live files, without a server to the example */
    async startOver(): Promise<void> {
      const server = !!sync?.enabled;
      const ok = await ask({ title: t("confirm.title"), message: server ? t("sync.confirmReload") : t("action.confirmReset"), confirmLabel: server ? t("sync.reload") : t("action.reset"), cancelLabel: t("confirm.cancel") });
      if (ok) { if (server) await sync.reload(); else reset(); setSelected(null); }
    },
    /** `parent`: id of the service group the new one is nested in */
    addGroup(kind: GroupKind, parent?: string): Group {
      const g = newGroup(kind === "service" ? `Group ${cfg.groups.length + 1}` : `Links ${cfg.groups.length + 1}`, kind);
      if (g.kind === "service" && parent) g.parent = parent;
      setGroups((gs) => [...gs, g]);
      return g;
    },
    addItem(g: Group): Service | Bookmark {
      const it = g.kind === "service" ? newService(`Service ${g.items.length + 1}`) : newBookmark(`Bookmark ${g.items.length + 1}`, NEW_HREF);
      patchGroup(g.id, { items: [...itemsOf(g), it] });
      return it;
    },
    duplicateItem(g: Group, it: Service | Bookmark): Service | Bookmark {
      const items = itemsOf(g);
      const copy = cloneItem(it, uniqueName(it.name, items.map((x) => x.name)));
      patchGroup(g.id, { items: insertAfter(items, items.findIndex((x) => x.id === it.id), copy) });
      return copy;
    },
    duplicateGroup(g: Group): Group {
      const copy = cloneGroup(cfg.groups, g, uniqueName(g.name, cfg.groups.map((x) => x.name)));
      setGroups((gs) => [...insertAfter(gs, gs.findIndex((x) => x.id === g.id), copy[0]), ...copy.slice(1)]);
      return copy[0];
    },
    async deleteGroup(g: Group): Promise<void> {
      const all = groupTree(cfg.groups, g); const gone = new Set(all.map((x) => x.id));
      const nested = [...all.slice(1).map((x) => x.name || t("item.unnamed")), ...hiddenGroups(cfg, g)];
      const count = all.reduce((n, x) => n + x.items.length, 0);
      const msg = count ? t("confirm.deleteGroup", { name: g.name, count }) : t("confirm.deleteGroupEmpty", { name: g.name });
      if (!(await confirmDelete(nested.length ? `${msg} ${t("confirm.deleteNested", { names: nested.join(", ") })}` : msg))) return;
      setGroups((gs) => gs.filter((x) => !gone.has(x.id)));
      if (selected && gone.has(selected.groupId)) setSelected(null);
    },
    moveItems(ids: ReadonlySet<string>, to: string): void {
      setGroups((gs) => [...moveItems(gs, ids, to)]);
      if (selected?.itemId && ids.has(selected.itemId)) setSelected({ groupId: to, itemId: selected.itemId });
    },
    async deleteItems(ids: ReadonlySet<string>): Promise<boolean> {
      if (!(await confirmDelete(t("confirm.deleteItems", { count: ids.size })))) return false;
      setGroups((gs) => removeItems(gs, ids));
      if (selected?.itemId && ids.has(selected.itemId)) setSelected(null);
      return true;
    },
    async deleteItem(g: Group, it: Service | Bookmark): Promise<void> {
      if (!(await confirmDelete(t("confirm.deleteItem", { name: it.name || t("item.unnamed") })))) return;
      patchGroup(g.id, { items: itemsOf(g).filter((x) => x.id !== it.id) });
      if (selected && selected.itemId === it.id) setSelected({ groupId: g.id, itemId: null });
    },
  };
}
