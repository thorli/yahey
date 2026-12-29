// Drag & drop for groups, items and simple lists (dnd-kit). Dragging only by the handle, also by keyboard.
import { createContext, useContext, useMemo, useState } from "react";
import type { CSSProperties, HTMLAttributes, ReactNode } from "react";
import { createPortal } from "react-dom";
import { childGroups } from "@hpe/core";
import type { Bookmark, Group, Service } from "@hpe/core";
import {
  DndContext, DragOverlay, PointerSensor, KeyboardSensor, useSensor, useSensors,
  closestCenter, pointerWithin, rectIntersection, getFirstCollision,
} from "@dnd-kit/core";
import type { Announcements, CollisionDetection, DragEndEvent, DragOverEvent, DragStartEvent, KeyboardCoordinateGetter, UniqueIdentifier } from "@dnd-kit/core";
import {
  SortableContext, useSortable, sortableKeyboardCoordinates,
  verticalListSortingStrategy, rectSortingStrategy, horizontalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useT } from "./context";

const STRATEGIES = { vertical: verticalListSortingStrategy, rect: rectSortingStrategy, horizontal: horizontalListSortingStrategy };
type Strategy = keyof typeof STRATEGIES;
/** What a sortable element says about itself (SortableBox) */
interface Placed { data: { current?: { type?: string; parent?: string } } }

/** Groups that `a` can change places with: those of the same level */
const sameLevel = (a: Placed) => (c: Placed) => c.data.current?.type === "group" && c.data.current?.parent === a.data.current?.parent;

/* When moving a group by keyboard only take other groups of its level as targets, not their items */
const boardKeyboardCoordinates: KeyboardCoordinateGetter = (event, args) => {
  const ctx = args.context;
  const active = ctx.active;
  if (active?.data.current?.type !== "group") return sortableKeyboardCoordinates(event, args);
  const groupsOnly = {
    getEnabled: () => ctx.droppableContainers.getEnabled().filter(sameLevel(active)),
    get: (id: UniqueIdentifier) => ctx.droppableContainers.get(id),
  };
  return sortableKeyboardCoordinates(event, { ...args, context: { ...ctx, droppableContainers: groupsOnly as typeof ctx.droppableContainers } });
};

function useDndSensors(coordinateGetter: KeyboardCoordinateGetter = sortableKeyboardCoordinates) {
  return useSensors(
    // 6 px of movement so that a click on the handle does not count as a drag
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter }),
  );
}

/* ---------------------------------------------------------------- Handle */

const HandleCtx = createContext<Pick<ReturnType<typeof useSortable>, "setActivatorNodeRef" | "attributes" | "listeners"> | null>(null);

/** CSS zoom of the area around sortable elements. Pointer distances are screen pixels, a transform inside the area is zoomed once more. */
export const ZoomCtx = createContext(1);

/** Element that is sortable. The handle (DragHandle) inside it starts the drag. `attrs`: further attributes of the element. */
export function SortableBox({ id, type, parent, as: Tag = "div", className, style, children, attrs }: {
  id: string; type: string; parent?: string; as?: "div" | "li"; className?: string; style?: CSSProperties; children?: ReactNode; attrs?: HTMLAttributes<HTMLElement> & { "data-name"?: string };
}) {
  const zoom = useContext(ZoomCtx);
  const { setNodeRef, setActivatorNodeRef, attributes, listeners, transform, transition, isDragging } = useSortable({ id, data: { type, parent } });
  const merged = { ...style, transform: CSS.Transform.toString(transform && { ...transform, x: transform.x / zoom, y: transform.y / zoom }), transition, opacity: isDragging ? 0.35 : style?.opacity };
  return (
    <HandleCtx.Provider value={{ setActivatorNodeRef, attributes, listeners }}>
      <Tag {...attrs} ref={setNodeRef} style={merged} className={className}>{children}</Tag>
    </HandleCtx.Provider>
  );
}

export function DragHandle({ className = "", children, label, zoom }: { className?: string; children?: ReactNode; label?: string; zoom?: number }) {
  const t = useT();
  const h = useContext(HandleCtx);
  if (!h) return null;
  return (
    <button type="button" ref={h.setActivatorNodeRef} {...h.attributes} {...h.listeners}
      aria-label={label || t("dnd.handle")} title={label || t("dnd.handle")}
      style={zoom ? { zoom } : undefined} className={`cursor-grab touch-none active:cursor-grabbing ${className}`}>
      {children}
    </button>
  );
}

/* On the page itself: inside the preview, which contains its layout, a fixed position would count from the preview */
const overlay = (content: ReactNode) => createPortal(<DragOverlay>{content}</DragOverlay>, document.body);

/* --------------------------------------------------------------- Announcements */

function useAnnouncements(nameOf: (id: string) => string): { screenReaderInstructions: { draggable: string }; announcements: Announcements } {
  const t = useT();
  return {
    screenReaderInstructions: { draggable: t("dnd.instructions") },
    announcements: {
      onDragStart: ({ active }) => t("dnd.picked", { name: nameOf(String(active.id)) }),
      onDragOver: ({ active, over }) => (over ? t("dnd.over", { name: nameOf(String(active.id)), target: nameOf(String(over.id)) }) : undefined),
      onDragEnd: ({ active }) => t("dnd.dropped", { name: nameOf(String(active.id)) }),
      onDragCancel: ({ active }) => t("dnd.cancelled", { name: nameOf(String(active.id)) }),
    },
  };
}

/* ---------------------------------------------------------- Simple list */

/** A list of elements with a unique id, e.g. the info widgets. onReorder receives start and target index. */
export function SortableList({ ids, onReorder, strategy = "vertical", nameOf, renderOverlay, children }: {
  ids: string[]; onReorder: (from: number, to: number) => void; strategy?: Strategy; nameOf?: (id: string) => string; renderOverlay?: (id: string) => ReactNode; children?: ReactNode;
}) {
  const sensors = useDndSensors();
  const [activeId, setActiveId] = useState<string | null>(null);
  const a11y = useAnnouncements(nameOf || ((id: string) => id));
  const end = (e: DragEndEvent) => {
    setActiveId(null);
    if (!e.over || e.active.id === e.over.id) return;
    const from = ids.indexOf(String(e.active.id));
    const to = ids.indexOf(String(e.over.id));
    if (from >= 0 && to >= 0) onReorder(from, to);
  };
  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} accessibility={a11y}
      onDragStart={(e: DragStartEvent) => setActiveId(String(e.active.id))} onDragEnd={end} onDragCancel={() => setActiveId(null)}>
      <SortableContext items={ids} strategy={STRATEGIES[strategy]}>{children}</SortableContext>
      {overlay(activeId && renderOverlay ? renderOverlay(activeId) : null)}
    </DndContext>
  );
}

/* --------------------------------------------- Board: groups and items */

interface Layout { items: Record<string, string[]> }
const NO_SENSORS: never[] = [];

/** View of groups and items that BoardDnd passes to its children (during dragging with the preview order) */
export interface Board {
  /** Ids of the groups nested in `parent`, without it the top level */
  groupsIn: (parent?: string) => string[];
  itemsOf: (gid: string) => string[];
  containerOf: (id: string) => string | undefined;
  groupById: Record<string, Group>;
  itemById: Record<string, Service | Bookmark>;
  active: { id: string; type: string } | null;
}
const BoardCtx = createContext<Board | null>(null);
export const useBoard = (): Board => {
  const v = useContext(BoardCtx);
  if (!v) throw new Error("useBoard needs a BoardDnd");
  return v;
};

/**
 * Sort groups and items together, also items between groups.
 * While dragging only a preview of the order is changed (layout); only on release
 * ONE call goes to onMoveItem/onMoveGroup, so that the history gets a single step.
 * Moving between service and bookmark groups is not allowed. `locked`: nothing can be moved.
 */
export function BoardDnd({ groups, locked, onMoveItem, onMoveGroup, renderOverlay, children }: {
  groups: Group[]; locked?: boolean; onMoveItem: (id: string, gid: string, index: number) => void; onMoveGroup: (id: string, index: number) => void;
  renderOverlay?: (active: { id: string; type: string }, board: Board) => ReactNode; children: ReactNode | ((board: Board) => ReactNode);
}) {
  const sensors = useDndSensors(boardKeyboardCoordinates);
  const [layout, setLayout] = useState<Layout | null>(null);
  const [active, setActive] = useState<{ id: string; type: string } | null>(null);

  const base = useMemo<Layout>(() => ({
    items: Object.fromEntries(groups.map((g) => [g.id, g.items.map((i) => i.id)])),
  }), [groups]);
  const cur = layout || base;

  const groupById = useMemo(() => Object.fromEntries(groups.map((g) => [g.id, g])), [groups]);
  const itemById = useMemo(() => Object.fromEntries(groups.flatMap((g) => g.items.map((i): [string, Service | Bookmark] => [i.id, i]))), [groups]);
  const groupsIn = (parent?: string) => childGroups(groups, parent).map((g) => g.id);
  const kindOf = (gid: string) => groupById[gid]?.kind;
  const nameOf = (id: string) => groupById[id]?.name || itemById[id]?.name || id;
  const containerOf = (id: string, lay: Layout) => (lay.items[id] ? id : Object.keys(lay.items).find((k) => lay.items[k].includes(id)));

  const a11y = useAnnouncements(nameOf);

  /* Groups are only compared with groups; items with items and groups (as containers). */
  const collision: CollisionDetection = (args) => {
    const type = args.active.data.current?.type;
    if (type === "group") {
      return closestCenter({ ...args, droppableContainers: args.droppableContainers.filter(sameLevel(args.active)) });
    }
    const hits = pointerWithin(args);
    const found = hits.length ? hits : rectIntersection(args);
    let overId = getFirstCollision(found, "id");
    if (overId == null) return [];
    const lay = layout || base;
    if (lay.items[String(overId)]) {
      // over a group: take the next item in it, for an empty group the group itself
      const inside = lay.items[String(overId)];
      if (inside.length) {
        const nearest = closestCenter({ ...args, droppableContainers: args.droppableContainers.filter((c) => inside.includes(String(c.id)) && c.id !== args.active.id) });
        if (nearest.length) overId = nearest[0].id;
      }
    }
    return [{ id: overId }];
  };

  const start = (e: DragStartEvent) => {
    setActive({ id: String(e.active.id), type: e.active.data.current?.type });
    setLayout(base);
  };

  const over = (e: DragOverEvent) => {
    if (active?.type !== "item" && e.active.data.current?.type !== "item") return;
    const { active: a, over: o } = e;
    if (!o) return;
    setLayout((prev) => {
      const lay = prev || base;
      const from = containerOf(String(a.id), lay);
      const to = containerOf(String(o.id), lay);
      if (!from || !to || from === to || kindOf(from) !== kindOf(to)) return lay;
      const target = lay.items[to];
      let index: number;
      if (lay.items[String(o.id)]) index = target.length;
      else {
        const rect = a.rect.current.translated;
        const ac = rect ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 } : { x: 0, y: 0 };
        const oc = { x: o.rect.left + o.rect.width / 2, y: o.rect.top + o.rect.height / 2 };
        const dy = ac.y - oc.y; const dx = ac.x - oc.x;
        const after = Math.abs(dy) > o.rect.height * 0.25 ? dy > 0 : dx > 0;
        index = target.indexOf(String(o.id)) + (after ? 1 : 0);
      }
      return {
        items: { ...lay.items, [from]: lay.items[from].filter((i) => i !== String(a.id)), [to]: [...target.slice(0, index), String(a.id), ...target.slice(index)] },
      };
    });
  };

  const end = (e: DragEndEvent) => {
    const lay = layout || base;
    const type = e.active.data.current?.type;
    setActive(null); setLayout(null);
    const id = String(e.active.id);
    if (type === "group") {
      if (!e.over) return;
      const level = groupsIn(groupById[id]?.parent);
      const from = level.indexOf(id);
      const to = level.indexOf(String(e.over.id));
      if (from >= 0 && to >= 0 && from !== to) onMoveGroup(id, to);
      return;
    }
    const gid = containerOf(id, lay);
    if (!gid) return;
    let index = lay.items[gid].indexOf(id);
    if (e.over && !lay.items[String(e.over.id)]) {
      const overIndex = lay.items[gid].indexOf(String(e.over.id));
      if (overIndex >= 0) index = overIndex;
    }
    onMoveItem(id, gid, index);
  };

  const ctx = { groupsIn, itemsOf: (gid: string) => cur.items[gid] || [], containerOf: (id: string) => containerOf(id, cur), groupById, itemById, active };

  return (
    <BoardCtx.Provider value={ctx}>
      <DndContext key={String(!!locked)} sensors={locked ? NO_SENSORS : sensors} collisionDetection={collision} accessibility={a11y}
        onDragStart={start} onDragOver={over} onDragEnd={end} onDragCancel={() => { setActive(null); setLayout(null); }}>
        {typeof children === "function" ? children(ctx) : children}
        {overlay(active && renderOverlay ? renderOverlay(active, ctx) : null)}
      </DndContext>
    </BoardCtx.Provider>
  );
}

export function GroupList({ parent, strategy = "vertical", children }: { parent?: string; strategy?: Strategy; children?: ReactNode }) {
  const b = useBoard();
  return <SortableContext items={b.groupsIn(parent)} strategy={STRATEGIES[strategy]}>{children}</SortableContext>;
}

export function ItemList({ gid, strategy = "vertical", children }: { gid: string; strategy?: Strategy; children?: ReactNode }) {
  const b = useBoard();
  return <SortableContext items={b.itemsOf(gid)} strategy={STRATEGIES[strategy]}>{children}</SortableContext>;
}
