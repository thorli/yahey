// Parts of the replicated dashboard: the frame with palette and custom.css, cards and group heads. Used by the preview and the template gallery.
import { createContext, useContext, useId, useMemo } from "react";
import type { AnchorHTMLAttributes, CSSProperties, HTMLAttributes, ReactNode } from "react";
import { BLUR_STEPS, BRIGHTNESS_STEPS, PALETTES, SATURATE_STEPS, childGroups, tabsOf } from '@hpe/core';
import type { Background, Config, Group, Settings } from '@hpe/core';
import { useAuth } from './auth';
import { localImageUrl } from './local-image';
import type { ImageDirs } from './local-image';
import { cx } from './ui';
import './styles/homepage.css';

/** html, :root and body of a selector become the elements that stand for them in the replica, with the same weight */
export const mapSelector = (sel: string): string => sel
  .replace(/:root(?![\w-])/g, ".hp-html")
  .replace(/(^|[\s>+~,(])(html|body)(?![\w-])/g, (_, before: string, el: string) => `${before}div:where(.hp-${el})`);

/** custom.css limited to the elements below `.scope`. The browser parses it first, so an unfinished rule cannot reach the editor around the preview. */
function scopeCss(css: string, scope: string, dirs: ImageDirs): string {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(css);
  const map = (rules: CSSRuleList) => {
    for (const r of rules) {
      if (r instanceof CSSStyleRule) r.selectorText = mapSelector(r.selectorText);
      if ('cssRules' in r && !(r instanceof CSSKeyframesRule)) map(r.cssRules as CSSRuleList);
    }
  };
  map(sheet.cssRules);
  const all = [...sheet.cssRules];
  /* these name something for the whole page and may not stand inside another rule */
  const global = (r: CSSRule) => r instanceof CSSKeyframesRule || r instanceof CSSFontFaceRule || r.constructor.name === "CSSPropertyRule";
  const text = (rs: CSSRule[]) => rs.map((r) => r.cssText).join("\n");
  return `${text(all.filter(global))}\n:where(.${scope}) {\n${text(all.filter((r) => !global(r)))}\n}`
    .replace(/url\("(\/[^"]+)"\)/g, (m, path: string) => { const url = localImageUrl(path, dirs); return url ? `url(${JSON.stringify(url)})` : m; });
}

const px = (step: string) => BLUR_STEPS.find(([k]) => k === step)?.[1];
const SHADES = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900];
const paletteCss = (scope: string, color: string) => {
  const name = PALETTES[color] ? color : "slate";
  return `:where(.${scope} .hp-html).theme-${name}{${PALETTES[name].split(", ").map((c, i) => `--color-${SHADES[i]}:${c}`).join(";")}}`;
};

/** Filters of the page over the background image. Only the steps homepage has a class for do something there, see SATURATE_STEPS. */
export const pageFilter = (bg: Background) => [
  px(bg.blur) && px(bg.blur) !== "0" && `blur(${px(bg.blur)})`,
  SATURATE_STEPS.includes(bg.saturate) && `saturate(${bg.saturate}%)`,
  BRIGHTNESS_STEPS.includes(bg.brightness) && `brightness(${bg.brightness}%)`,
].filter(Boolean).join(" ") || undefined;

const HEAD_CLASS: Record<string, string> = { boxed: "hp-boxed", clean: "", boxedWidgets: "hp-boxed-widgets" };
export const headClass = (s: Settings) => HEAD_CLASS[s.headerStyle] ?? "hp-underlined";

type Look = Pick<Config, "settings" | "background" | "customCss">;

/** Page frame of homepage: palette, theme and font classes, background image and custom.css. `bare` leaves out the ground, for a card that is being dragged. */
export function DashFrame({ look, bare, style, children }: { look: Look; bare?: boolean; style?: CSSProperties; children: ReactNode }) {
  const scope = `hp-${useId().replace(/\W/g, "")}`;
  const { imageDirs } = useAuth();
  const { settings: s, background: bg } = look;
  const custom = useMemo(() => scopeCss(look.customCss, scope, imageDirs), [look.customCss, scope, imageDirs]);
  const cardBlur = px(s.cardBlur);
  const cover = bg.opacity !== "" && !isNaN(Number(bg.opacity)) ? 1 - Number(bg.opacity) / 100 : 0;
  const shade = `rgb(var(--bg-color) / ${cover})`;
  const ground = bare ? { background: "none", backgroundImage: "none" } : undefined;
  return (
    <div className={cx("hp", scope)} style={{ ...style, ...(bare ? { minHeight: 0, contain: "none" } : {}),
      ["--hp-blur" as string]: cardBlur && cardBlur !== "0" ? `blur(${cardBlur})` : "none", ["--hp-filter" as string]: pageFilter(bg) ?? "none" }}>
      <style>{paletteCss(scope, s.color)}</style>
      <style>{custom}</style>
      <div style={ground} className={cx("hp-html", s.theme === "light" ? "light" : "dark", `theme-${PALETTES[s.color] ? s.color : "slate"}`,
        s.font === "plex" && "font-plex", s.font === "plexData" && "font-plex-data", s.cardStyle === "hairline" && "hp-hairline", s.blockStyle === "refined" && "hp-refined")}>
        <div className="hp-body" style={ground}>
          <div id="__next" style={ground}>
            {bg.image && !bare && <div id="background" aria-hidden="true"
              style={{ backgroundImage: `linear-gradient(${shade}, ${shade}), url(${JSON.stringify(localImageUrl(bg.image, imageDirs) ?? bg.image)})` }} />}
            <div id="page_wrapper"><div id="inner_wrapper">{children}</div></div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Width the page is laid out for. homepage changes its columns at 768, 1024, 1280 and 1792 px. */
export const PageWidth = createContext(1280);

const CONTAINERS = [1792, 1536, 1280, 1024, 768, 640];
export function DashPage({ fullWidth, children }: { fullWidth: boolean; children: ReactNode }) {
  const w = useContext(PageWidth);
  return <div className="hp-container" style={{ maxWidth: fullWidth ? undefined : CONTAINERS.find((c) => c <= w) }}>{children}</div>;
}

/** Share of a row that a group takes (services/group.jsx and bookmarks/group.jsx). The configured maximum only counts from 1792 px. */
export function groupColumns(w: number, kind: "service" | "bookmark", s: Settings): number {
  const step = w < 768 ? 0 : w < 1024 ? 1 : w < 1280 ? 2 : 3;
  const max = Number(kind === "service" ? s.maxGroupColumns : s.maxBookmarkGroupColumns);
  if (w >= 1792 && max > (kind === "service" ? 4 : 6)) return Math.min(max, 8);
  return (kind === "service" ? [1, 2, 3, 4] : [1, 4, 5, 6])[step];
}
/** Widths of the top-level groups on a large screen, laid out as the flex row they share (flex-1 with the basis of groupColumns) */
function groupWidths(groups: Group[], s: Settings): number[] {
  const lines: number[][] = [];
  let used = 2;
  for (const g of groups) {
    const basis = g.style === "row" ? 1 : 1 / groupColumns(1920, g.kind, s);
    if (used + basis > 1.0001) { lines.push([]); used = 0; }
    lines[lines.length - 1].push(basis);
    used += basis;
  }
  return lines.flatMap((l) => l.map((b) => b + (1 - l.reduce((x, y) => x + y, 0)) / l.length));
}
/** Why the maximum of columns changes nothing for these groups: all fill a `row`, or too `few` stand side by side. null = it does change something. */
export function columnsIdle(kind: Group["kind"], { groups, settings }: Pick<Config, "groups" | "settings">): "rows" | "few" | null {
  const top = childGroups(groups);
  const own = top.filter((g) => g.kind === kind);
  if (own.length && own.every((g) => g.style === "row")) return "rows";
  const tabs = tabsOf(groups);
  const key = kind === "service" ? "maxGroupColumns" : "maxBookmarkGroupColumns";
  const pages = (tabs.length ? tabs : [""]).map((tab) => top.filter((g) => !tab || !g.tab || g.tab === tab));
  const looks = [4, 5, 6, 7, 8].map((n) => pages.map((p) => groupWidths(p, { ...settings, [key]: n }).map((w) => w.toFixed(3)).join()).join("|"));
  return new Set(looks).size > 1 ? null : "few";
}
/** Whether the page looks as set only on a large monitor: full width, or more columns than homepage shows below 1792 px. */
export const needsWide = (cfg: Pick<Config, "groups" | "settings">): boolean => cfg.settings.fullWidth
  || (Number(cfg.settings.maxGroupColumns) > 4 && !columnsIdle("service", cfg))
  || (Number(cfg.settings.maxBookmarkGroupColumns) > 6 && !columnsIdle("bookmark", cfg));
/** Zoom of the preview: a laptop (1280 px) or a large monitor (1920 px) fitted into the pane, never enlarged.
    Below 640 px the large monitor would be too small to read, and the handle of a card could be cut off completely. */
export const previewZoom = (pane: number, wide: boolean): number => Math.min(1, pane < 640 ? Math.max(0.85, pane / 1280) : wide ? pane / 1920 : Math.max(0.7, pane / 1280));
export const rowColumns = (w: number, columns: number | undefined) => (w < 768 ? 1 : w < 1024 ? Math.min(2, columns || 1) : columns || 1);

/* ---- Cards ---- */

export interface Tag { kind: string; text: string }
const TAG_CLASS: Record<string, string> = { ping: "service-ping", siteMonitor: "service-site-monitor", container: "service-container-stats", proxmox: "service-proxmoxstatus" };

/** Service card with the markup of services/item.jsx; each entry of `blocks` is the row of one widget */
export function ServiceTile({ icon, name, description, tags, dots, blocks, ...rest }: Omit<HTMLAttributes<HTMLDivElement>, "name"> & {
  icon: ReactNode; name: string; description?: string; tags: Tag[]; dots: boolean; blocks: Array<Array<[value: string, label: string]>>;
}) {
  return (
    <div {...rest} className="service-card">
      <div className="service-title">
        {icon && <div className="service-icon">{icon}</div>}
        <div className="service-title-text"><div className="service-name">{name}{description && <p className="service-description">{description}</p>}</div></div>
        {tags.length > 0 && <div className={cx("service-tags", dots && "hp-dots")}>
          {tags.map((x) => <div key={x.kind} className={cx("service-tag", TAG_CLASS[x.kind])} title={x.kind}><div className="hp-tag"><div>{dots ? null : x.text}</div></div></div>)}
        </div>}
      </div>
      {blocks.map((row, i) => (
        <div key={i} className="service-container">
          {row.map(([value, label], j) => <div key={j} className="service-block"><div className="service-block-value">{value}</div><div className="service-block-label">{label}</div></div>)}
        </div>
      ))}
    </div>
  );
}

/** Bookmark with the markup of bookmarks/item.jsx. Without an address it is only a button in the preview. */
export function BookmarkTile({ icon, name, description, iconOnly, ...rest }: Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "name"> & {
  icon: ReactNode; name: string; description?: string; iconOnly: boolean;
}) {
  return iconOnly ? <a {...rest} title={name} aria-label={name}><div className="bookmark-icon">{icon}</div></a> : (
    <a {...rest}>
      <div className="hp-bookmark">
        <div className="bookmark-icon">{icon}</div>
        <div className="bookmark-text"><div className="bookmark-name">{name}</div><div className="bookmark-description">{description}</div></div>
      </div>
    </a>
  );
}
