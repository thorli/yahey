// Settings of the look: appearance, background filters and page layout as sliders, pictures and swatches.
import type { CSSProperties, ReactNode } from "react";
import { BLUR_STEPS, BRIGHTNESS_STEPS, DEFAULT_CONFIG, PALETTES, groupsSideBySide, imageFilter, SATURATE_STEPS, templateCssId, withImageFilter, withTemplateCss } from '@hpe/core';
import type { Background, Config, Settings } from '@hpe/core';
import { useEditor, useT } from './context';
import { CopyBox } from './copy-box';
import { columnsIdle, pageFilter } from './dashboard';
import { DocLink, Hint, Toggle } from './forms-ui';
import { Button, StepSlider, SwatchChoice, TileChoice } from './ui';

const D = DEFAULT_CONFIG.settings;
const shades = (color: string) => (PALETTES[color] ?? PALETTES.slate).split(", ").map((c) => `rgb(${c})`);

/** Sets settings and says how a key gets back to its default (undefined while it has it) */
function useLook(cfg: Config) {
  const { setSettings } = useEditor();
  const s = cfg.settings;
  return {
    s, set: setSettings,
    reset: (k: keyof Settings) => (s[k] === D[k] ? undefined : () => setSettings({ [k]: D[k] })),
  };
}

/* ---- Small pictures in the colours of the page ---- */

function usePicture(s: Settings) {
  const dark = s.theme !== "light";
  const c = shades(s.color);
  const ground = { background: dark ? c[8] : c[0], color: dark ? c[2] : c[7], height: "100%", padding: 6, display: "flex", flexDirection: "column", gap: 5 } as const;
  const fill = dark ? "rgb(255 255 255 / 0.16)" : "rgb(0 0 0 / 0.1)";
  const bar = (width: string | number, height = 4, style?: CSSProperties) => <span style={{ display: "block", width, height, borderRadius: 2, background: "currentColor", opacity: 0.8, ...style }} />;
  const box = (style?: CSSProperties, children?: ReactNode) => <span style={{ display: "flex", flex: 1, gap: 4, padding: 5, borderRadius: 4, background: fill, ...style }}>{children}</span>;
  const row = (children: ReactNode, style?: CSSProperties) => <span style={{ display: "flex", gap: 4, ...style }}>{children}</span>;
  const page = (children: ReactNode, style?: CSSProperties) => <span style={{ ...ground, ...style }}>{children}</span>;
  return { page, box, row, bar, fill, colors: c };
}

/* "" and "none" both mean no blur; the first step writes nothing */
const BLURS = ["", ...BLUR_STEPS.map(([v]) => v).filter((v) => v !== "none")];
function BlurSlider({ label, name, value, onChange, disabled, hint }: { label: string; name: string; value: string; onChange: (v: string) => void; disabled?: boolean; hint?: ReactNode }) {
  const t = useT();
  const at = Math.max(0, BLURS.indexOf(value));
  const px = BLUR_STEPS.find(([v]) => v === value)?.[1];
  return <StepSlider label={label} name={name} steps={BLURS.length} index={at} disabled={disabled} hint={hint} value={at > 0 ? `${value} · ${px}` : value && value !== "none" ? value : t("look.off")}
    onChange={(i) => onChange(BLURS[i])} onReset={value === "" ? undefined : () => onChange("")} />;
}

/* "none" is no frost either */
const frosted = (s: Settings) => BLURS.indexOf(s.cardBlur) > 0;
const NO_FILTERS = { blur: "", saturate: "", brightness: "" };

/** Only while filters of the background keep the cards from being frosted: which ones, a button that resets them, and how to keep the effect */
export function FrostBlocked({ cfg }: { cfg: Config }) {
  const t = useT();
  const { setCfg } = useEditor();
  const bg = cfg.background;
  const filter = pageFilter(bg);
  if (!filter) return null;
  const names = (["blur", "saturate", "brightness"] as const).filter((k) => pageFilter({ ...bg, ...NO_FILTERS, [k]: bg[k] }))
    .map((k) => `${t(`look.${k}`)} ${bg[k]}${k === "blur" ? "" : " %"}`).join(", ");
  const frost = (keep: boolean) => setCfg((c) => ({
    ...c, background: { ...c.background, ...NO_FILTERS }, settings: { ...c.settings, cardBlur: frosted(c.settings) ? c.settings.cardBlur : "md" }, customCss: keep ? withImageFilter(c.customCss, filter) : c.customCss,
  }));
  return (
    <div className="mb-5 rounded-lg border border-line-soft bg-sunken px-3 py-2.5 text-[0.8125rem] leading-snug text-fg-2">
      <p>{t("look.frost.blocked", { filters: names })}</p>
      <Button size="sm" className="my-2" onClick={() => frost(false)}>{t("look.frost.reset")}</Button>
      {bg.image && (
        <details>
          <summary className="cursor-pointer text-muted hover:text-fg">{t("look.frost.keep")}</summary>
          <p className="mt-2">{t("look.frost.less")}</p>
          <p className="mt-2">{t("look.frost.css")}</p>
          <CopyBox text={withImageFilter("", filter).trim()} />
          <Button size="sm" className="mt-2" onClick={() => frost(true)}>{t("look.frost.insert")}</Button>
        </details>
      )}
    </div>
  );
}

/** Appearance: theme, palette, info bar, cards, font and icons */
export function LookControls({ cfg }: { cfg: Config }) {
  const t = useT();
  const { setCfg } = useEditor();
  const { s, set, reset } = useLook(cfg);
  const { page, box, row, bar, fill } = usePicture(s);
  const css = templateCssId(cfg.customCss);
  const mono = "ui-monospace, Consolas, monospace";
  const theme = (ink: string, ground: string) => <span style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100%", background: ground, color: ink, fontSize: 18, fontWeight: 600 }}>Aa</span>;
  const c = shades(s.color);
  const head = (style: CSSProperties, item?: CSSProperties) => page(<>{row(<>{[9, 9, 15].map((w, i) => <span key={i} style={{ padding: 3, borderRadius: 3, ...item }}>{bar(w)}</span>)}</>, { padding: 2, borderRadius: 4, ...style })}{row(<>{box()}{box()}</>, { flex: 1 })}</>);
  const card = (style: CSSProperties) => page(box({ alignItems: "center", ...style }, <>{bar(14, 14)}<span style={{ display: "grid", gap: 3, flex: 1 }}>{bar("80%")}{bar("50%", 3)}</span></>), { justifyContent: "center", padding: 8 });
  const values = (font?: string, weight = 300, label = 700) => page(<span style={{ margin: "auto", textAlign: "center", lineHeight: 1.2 }}><span style={{ display: "block", fontSize: 16, fontWeight: weight, fontFamily: font }}>212</span><span style={{ fontSize: 9, fontWeight: label }}>INFO</span></span>);
  const status = (tag: ReactNode) => page(<span style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flex: 1, padding: 6, borderRadius: 4, background: fill }}>{bar("45%", 5)}{tag}</span>);
  const label = (text: string) => <span style={{ fontSize: 9, fontWeight: 700, color: "#10b981" }}>{text}</span>;
  return (
    <>
      {css && (
        <div className="mb-5 rounded-lg border border-line-soft bg-sunken/50 p-3">
          <p className="text-sm text-fg">{t("look.css", { name: t(`tpl.${css}.name`) })}</p>
          <div className="mt-2 flex flex-wrap gap-2"><Button size="sm" onClick={() => setCfg((x) => ({ ...x, customCss: withTemplateCss(x.customCss, "") }))}>{t("look.cssRemove")}</Button></div>
        </div>
      )}
      <TileChoice label={t("look.theme")} name="theme" value={s.theme} onChange={(theme) => set({ theme })} options={[
        { value: "dark", label: t("look.theme.dark"), picture: theme(c[2], c[8]) }, { value: "light", label: t("look.theme.light"), picture: theme(c[7], c[0]) }]} />
      <SwatchChoice label={t("look.color")} name="color" value={s.color} onChange={(color) => set({ color })}
        options={Object.keys(PALETTES).map((value) => ({ value, ground: shades(value)[s.theme === "light" ? 0 : 8], dot: shades(value)[5] }))} />
      <TileChoice label={t("look.headerStyle")} name="headerStyle" value={s.headerStyle} onChange={(headerStyle) => set({ headerStyle })} hint={t("hint.headerStyle")} options={[
        { value: "underlined", label: t("look.headerStyle.underlined"), picture: head({ borderBottom: "1px solid currentColor", borderRadius: 0 }) },
        { value: "boxed", label: t("look.headerStyle.boxed"), picture: head({ background: fill }) },
        { value: "boxedWidgets", label: t("look.headerStyle.boxedWidgets"), picture: head({}, { background: fill }) },
        { value: "clean", label: t("look.headerStyle.clean"), picture: head({}) }]} />
      <TileChoice label={t("look.cardStyle")} name="cardStyle" value={s.cardStyle} onChange={(cardStyle) => set({ cardStyle })} options={[
        { value: "", label: t("look.cardStyle.shadow"), picture: card({ flex: "none", boxShadow: "0 3px 6px rgb(0 0 0 / 0.45)" }) },
        { value: "hairline", label: t("look.cardStyle.hairline"), picture: card({ flex: "none", background: "none", boxShadow: "inset 0 0 0 1px currentColor" }) }]} />
      <BlurSlider label={t("look.cardBlur")} name="cardBlur" value={s.cardBlur} onChange={(cardBlur) => set({ cardBlur })} disabled={!!pageFilter(cfg.background)}
        hint={pageFilter(cfg.background) ? undefined : t("hint.cardBlur")} />
      <FrostBlocked cfg={cfg} />
      <TileChoice label={t("look.blockStyle")} name="blockStyle" value={s.blockStyle} onChange={(blockStyle) => set({ blockStyle })} options={[
        { value: "", label: t("look.blockStyle.default"), picture: values() }, { value: "refined", label: t("look.blockStyle.refined"), picture: values(undefined, 600, 500) }]} />
      <TileChoice label={t("look.font")} name="font" value={s.font} onChange={(font) => set({ font })} hint={t("look.fontHint")} options={[
        { value: "", label: "Manrope", picture: page(<span style={{ margin: "auto", fontSize: 15 }}>Abc 123</span>) },
        { value: "plexData", label: t("look.font.data"), picture: page(<span style={{ margin: "auto", fontSize: 15 }}>Abc <span style={{ fontFamily: mono }}>123</span></span>) },
        { value: "plex", label: "Plex Mono", picture: page(<span style={{ margin: "auto", fontSize: 14, fontFamily: mono }}>Abc 123</span>) }]} />
      <TileChoice label={t("look.iconStyle")} name="iconStyle" value={s.iconStyle} onChange={(iconStyle) => set({ iconStyle })} hint={t("look.iconStyleHint")} options={[
        { value: "gradient", label: t("look.iconStyle.gradient"), picture: page(<span style={{ margin: "auto", width: 26, height: 26, borderRadius: 7, background: `linear-gradient(${c[4]}, ${c[7]})` }} />) },
        { value: "theme", label: t("look.iconStyle.theme"), picture: page(<span style={{ margin: "auto", width: 26, height: 26, borderRadius: 7, background: s.theme === "light" ? c[9] : c[3] }} />) }]} />
      <TileChoice label={t("look.statusStyle")} name="statusStyle" value={s.statusStyle} onChange={(statusStyle) => set({ statusStyle })} options={[
        { value: "", label: t("look.statusStyle.text"), picture: status(label("48 MS")) }, { value: "basic", label: t("look.statusStyle.basic"), picture: status(label("UP")) },
        { value: "dot", label: t("look.statusStyle.dot"), picture: status(<span style={{ width: 9, height: 9, borderRadius: 99, background: "#10b981" }} />) }]} />
    </>
  );
}

const near = (steps: string[], v: string) => {
  const n = Number(v);
  return isNaN(n) ? steps.indexOf("100") : steps.reduce((best, x, i) => (Math.abs(Number(x) - n) < Math.abs(Number(steps[best]) - n) ? i : best), 0);
};
const OPACITY = Array.from({ length: 101 }, (_, i) => String(i));

/** Visibility and filters of the background image. A value homepage has no step for stays in the file until the slider is moved. */
export function BackgroundControls({ cfg }: { cfg: Config }) {
  const t = useT();
  const { setCfg } = useEditor();
  const bg = cfg.background;
  const inCss = imageFilter(cfg.customCss);
  const setBg = (p: Partial<Background>) => setCfg((c) => ({ ...c, background: { ...c.background, ...p } }));
  const percent = (k: "opacity" | "saturate" | "brightness", steps: string[], ends: [string, string]) => (
    <StepSlider label={t(`look.${k}`)} name={k} steps={steps.length} index={near(steps, bg[k] === "" ? "100" : bg[k])} ends={ends}
      value={bg[k] === "" ? `100 % ${t("opt.default")}` : `${bg[k]} %`} onChange={(i) => setBg({ [k]: steps[i] === "100" ? "" : steps[i] })} onReset={bg[k] === "" ? undefined : () => setBg({ [k]: "" })}
      hint={k !== "opacity" && bg[k] !== "" && !steps.includes(bg[k]) ? <span className="text-warn">{t("look.noStep", { value: bg[k], steps: steps.join(", ") })}</span> : undefined} />
  );
  return (
    <>
      {!bg.image && <Hint className="mb-4">{t("look.noImage")}</Hint>}
      {percent("opacity", OPACITY, [t("look.opacity.min"), t("look.opacity.max")])}
      <BlurSlider label={t("look.blur")} name="blur" value={bg.blur} onChange={(blur) => setBg({ blur })} />
      {percent("saturate", SATURATE_STEPS, [t("look.saturate.min"), t("look.saturate.max")])}
      {percent("brightness", BRIGHTNESS_STEPS, [t("look.brightness.min"), t("look.brightness.max")])}
      {frosted(cfg.settings) && <FrostBlocked cfg={cfg} />}
      {inCss && (
        <div className="text-[0.8125rem] leading-snug text-muted">
          <p className="mb-2">{t("look.frost.inCss", { filter: inCss })}</p>
          <Button size="sm" onClick={() => setCfg((c) => ({ ...c, customCss: withImageFilter(c.customCss, "") }))}>{t("look.frost.remove")}</Button>
        </div>
      )}
    </>
  );
}

/** Width, columns and group behaviour */
export function LayoutControls({ cfg }: { cfg: Config }) {
  const t = useT();
  const { setUi, setGroups } = useEditor();
  const { s, set, reset } = useLook(cfg);
  const { page, box, row, bar } = usePicture(s);
  /* Below `min` homepage uses its own columns, so the slider starts there. */
  const columns = (k: "maxGroupColumns" | "maxBookmarkGroupColumns", min: number) => {
    const kind = k === "maxGroupColumns" ? "service" : "bookmark";
    const idle = columnsIdle(kind, cfg);
    /* whether the slider would work once the groups stand next to each other */
    const works = idle && !columnsIdle(kind, { ...cfg, groups: groupsSideBySide(cfg.groups, kind) });
    return <StepSlider label={t(`look.${k}`)} name={k} steps={9 - min} index={Math.min(8, Math.max(min, Number(s[k]) || min)) - min} value={String(Math.max(min, Number(s[k]) || min))}
      onChange={(i) => set({ [k]: min + i })} onReset={reset(k)} ends={[String(min), "8"]}
      hint={idle && (
        <span className="mt-1 block rounded-lg border border-line-soft bg-sunken px-3 py-2.5 text-fg-2">
          {t(`look.columnsIdle.${idle}`, { groups: t(`look.groups.${kind}`), min: String(min) })}
          {(idle === "rows" || works) && <>
            <span className="my-2 block"><Button size="sm" onClick={() => { setGroups((gs) => groupsSideBySide(gs, kind)); setUi({ mainView: "preview" }); }}>{t("look.sideBySide")}</Button></span>
            {t("look.sideBySideHint")}{!works && <> {t("look.sideBySideFew", { min: String(min) })}</>}
          </>}
        </span>
      )} />;
  };
  const wide = (pad: string) => page(row(<>{box()}{box()}{box()}</>, { flex: 1, margin: `0 ${pad}` }));
  return (
    <>
      <TileChoice label={t("look.width")} name="fullWidth" value={String(s.fullWidth)} onChange={(v) => set({ fullWidth: v === "true" })} options={[
        { value: "false", label: t("look.width.centred"), picture: wide("18%") }, { value: "true", label: t("look.width.full"), picture: wide("0") }]} />
      {columns("maxGroupColumns", 4)}
      {columns("maxBookmarkGroupColumns", 6)}
      <div className="-mt-2 mb-5 text-[0.8125rem] leading-snug text-muted">
        {t("look.columnsHint")}
        <span className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
          <button type="button" onClick={() => { const el = document.getElementById("arrangements"); el?.scrollIntoView({ block: "start" }); el?.focus({ preventScroll: true }); }} className="text-accent hover:underline">{t("look.toArrangements")}</button>
          <DocLink href="https://gethomepage.dev/configs/settings/#maximum-group-columns" />
        </span>
      </div>
      <TileChoice label={t("look.bookmarksStyle")} name="bookmarksStyle" value={s.bookmarksStyle} onChange={(bookmarksStyle) => set({ bookmarksStyle })} options={[
        { value: "", label: t("look.bookmarksStyle.text"), picture: page([0, 1].map((i) => <span key={i} style={{ display: "flex" }}>{box({ alignItems: "center" }, <>{bar(9, 9)}{bar("60%")}</>)}</span>)) },
        { value: "icons", label: t("look.bookmarksStyle.icons"), picture: page(<span style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 5, margin: "auto 0" }}>{[0, 1, 2, 3].map((i) => <span key={i} style={{ display: "flex" }}>{box({ justifyContent: "center" }, bar(10, 10))}</span>)}</span>) }]} />
      <Toggle checked={s.useEqualHeights} onChange={(v) => set({ useEqualHeights: v })} label={t("look.useEqualHeights")} hint={t("toggle.useEqualHeights")} />
      <Toggle checked={!s.disableCollapse} onChange={(v) => set({ disableCollapse: !v })} label={t("look.collapse")} hint={t("look.collapseHint")} />
      <Toggle checked={s.groupsInitiallyCollapsed} onChange={(v) => set({ groupsInitiallyCollapsed: v })} label={t("look.groupsInitiallyCollapsed")} hint={t("toggle.groupsInitiallyCollapsed")} />
    </>
  );
}
