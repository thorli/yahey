/* Where the labels, lines and the card of the guide go (guide-ui.tsx). Only numbers in and out, so it can be tested without a browser. */

export interface Box { l: number; t: number; r: number; b: number }
export type Point = [x: number, y: number];
export interface Line { id: LabelId; points: Point[] }

/** What the overview explains, in reading order */
export const LABELS = ["nav", "backups", "help", "search", "undo", "publish", "connection", "settings", "structure", "form", "views", "preview"] as const;
export type LabelId = (typeof LABELS)[number];
/** Height a label takes at this width */
export type HeightOf = (id: LabelId, width: number) => number;

const EDGE = 14, GAP = 30, BETWEEN = 8;
const HEAD = 17; // from the top of a label to the middle of its title, where its line starts
const cx = (b: Box) => (b.l + b.r) / 2, cy = (b: Box) => (b.t + b.b) / 2;
const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

export interface Shrunk { width: number; scale: number; left: number; top: number; height: number }

/** How far the editor shrinks so that the labels fit around it. `height` is the one it needs before it is scaled. */
export function shrink(w: number, h: number, ids: readonly LabelId[], rail: boolean, heightOf: HeightOf): Shrunk {
  const width = clamp(w * 0.158, 158, 214);
  const scale = (w - 2 * (width + EDGE + GAP)) / w;
  const lastLine = (stack: LabelId[]) => stack.filter((id) => ids.includes(id)).reduce((at, id, i, all) => at + (i ? heightOf(all[i - 1], width) + BETWEEN : 0), EDGE + HEAD);
  const top = Math.max(lastLine(leftStack(rail)), lastLine(RIGHT)) + 20;
  const bottom = Math.max(heightOf("form", width), rail ? heightOf("structure", width) : 0) + EDGE + GAP;
  return { width, scale, left: (w - w * scale) / 2, top, height: (h - top - bottom) / scale };
}
const RIGHT: LabelId[] = ["publish", "connection", "settings"];
const leftStack = (rail: boolean): LabelId[] => (rail ? ["help"] : ["help", "backups", "nav"]);

/** Labels around the shrunk editor and the lines to what they explain. `boxes`: measured after shrinking; what is missing there gets no label. */
export function arrange(w: number, s: Shrunk, boxes: Partial<Record<LabelId, Box>>, rail: boolean, heightOf: HeightOf) {
  const at: Partial<Record<LabelId, { x: number; y: number; width: number }>> = {};
  const lines: Line[] = [];
  const { width } = s;
  const leftX = s.left - GAP - width, leftEnd = leftX + width, rightX = w - s.left + GAP;
  const put = (id: LabelId, x: number, y: number, wide = width) => { at[id] = { x, y, width: wide }; };
  const line = (id: LabelId, ...points: Point[]) => lines.push({ id, points });
  const { nav, backups, help, publish, structure, form, views, preview } = boxes;

  /* Header: stacked in the upper corners, each line goes sideways and then down */
  const target: Partial<Record<LabelId, number>> = {
    help: help && cx(help), backups: backups && cx(backups), nav: nav && (nav.l + (backups?.l ?? nav.r)) / 2,
    publish: publish && publish.r - 24 * s.scale, connection: boxes.connection && cx(boxes.connection), settings: boxes.settings && cx(boxes.settings),
  };
  const stack = (ids: LabelId[], x: number, from: number) => ids.reduce((y, id) => {
    const box = boxes[id], to = target[id];
    if (!box || to === undefined) return y;
    put(id, x, y);
    line(id, [from, y + HEAD], [to, y + HEAD], [to, box.t - 2]);
    return y + heightOf(id, width) + BETWEEN;
  }, EDGE);
  const leftY = stack(leftStack(rail), leftX, leftEnd), rightY = stack(RIGHT, rightX, rightX);

  /* Search and undo: side by side between the lines of the two stacks */
  const from = (target.help ?? s.left) + 12, to = Math.min(...RIGHT.map((id) => target[id] ?? w - s.left)) - 12;
  const half = Math.min(width, (to - from - 10) / 2), start = (from + to) / 2 - half - 5;
  (["search", "undo"] as const).forEach((id, i) => {
    const box = boxes[id];
    if (!box) return;
    const x = start + i * (half + 10), y = s.top - GAP - heightOf(id, half), end = y + heightOf(id, half);
    put(id, x, y, half);
    const aim = cx(box), off = clamp(aim, x + 12, x + half - 12);
    if (off === aim) line(id, [aim, end], [aim, box.t - 2]);
    else line(id, [off, end], [off, s.top - 13], [aim, s.top - 13], [aim, box.t - 2]);
  });

  /* Columns: beside or below the editor */
  if (form) {
    put("form", cx(form) - width / 2, form.b + GAP);
    line("form", [cx(form), form.b + GAP], [cx(form), form.b + 2]);
  }
  if (rail && nav) {
    const y = Math.max(leftY, nav.t + 8);
    put("nav", leftX, y);
    line("nav", [leftEnd, y + HEAD], [nav.l - 2, y + HEAD]);
    if (backups) {
      const y2 = Math.max(y + heightOf("nav", width) + BETWEEN, cy(backups) - HEAD), mid = leftEnd + GAP / 2;
      put("backups", leftX, y2);
      if (y2 + HEAD <= backups.b) line("backups", [leftEnd, y2 + HEAD], [backups.l - 2, y2 + HEAD]);
      else line("backups", [leftEnd, y2 + HEAD], [mid, y2 + HEAD], [mid, cy(backups)], [backups.l - 2, cy(backups)]);
    }
  }
  if (structure && rail && form) { // the rail is in the way on the left
    const edge = cx(form) - width / 2, x = Math.min(cx(structure), edge - 40);
    put("structure", edge - width - 12, structure.b + GAP);
    line("structure", [x, structure.b + GAP], [x, structure.b + 2]);
  } else if (structure) {
    const y = Math.max(leftY, cy(structure) - 60);
    put("structure", leftX, y);
    line("structure", [leftEnd, y + HEAD], [structure.l - 2, y + HEAD]);
  }
  let y = rightY;
  if (views) {
    y = Math.max(y, cy(views) - HEAD);
    const mid = rightX - GAP / 2;
    put("views", rightX, y);
    line("views", [rightX, y + HEAD], [mid, y + HEAD], [mid, cy(views)], [views.r + 2, cy(views)]);
    y += heightOf("views", width) + BETWEEN;
  }
  if (preview) {
    y = Math.max(y, cy(preview) - 60);
    put("preview", rightX, y);
    line("preview", [rightX, y + HEAD], [preview.r + 2, y + HEAD]);
  }
  return { at, lines };
}

/** Under this width the side panels lie over the preview (Editor.tsx) */
export const NARROW = 900;
const CARD = 340, CARD_GAP = 16, CARD_EDGE = 12;

/** Width of the tour card: beside a tall target it may become a little narrower */
export function cardWidth(w: number, box: Box): number {
  const room = Math.max(w - box.r, box.l) - CARD_GAP - CARD_EDGE;
  if (w < NARROW) return Math.min(CARD, w - 2 * CARD_EDGE);
  return box.b - box.t > 120 ? clamp(room, 260, CARD) : CARD;
}

/** The tour card next to its target. `side`: where the target is seen from the card; `bottom`: the target is only lit up to here, the card covers the rest */
export function placeCard(w: number, h: number, box: Box, width: number, height: number): { x: number; y: number; side?: "left" | "right" | "top"; bottom: number } {
  const maxY = h - height - CARD_EDGE, tall = box.b - box.t > 120;
  if (w < NARROW) {
    const y = cy(box) > h / 2 && box.t > height + 2 * CARD_EDGE ? CARD_EDGE : maxY;
    return { x: (w - width) / 2, y, bottom: y > box.t && y < box.b ? Math.max(box.t + 120, y - 10) : box.b };
  }
  const y = clamp(box.t + 60, CARD_EDGE, maxY);
  if (tall && box.r + CARD_GAP + width + CARD_EDGE <= w + 1) return { x: box.r + CARD_GAP, y, side: "left", bottom: box.b };
  if (tall && box.l - CARD_GAP - width >= CARD_EDGE - 1) return { x: box.l - CARD_GAP - width, y, side: "right", bottom: box.b };
  return { x: clamp(cx(box) - width / 2, CARD_EDGE, w - width - CARD_EDGE), y: Math.min(box.b + CARD_GAP + 4, maxY), side: "top", bottom: box.b };
}
