// Fields for an option whose possible values are known. Every one of them also takes a value of your own:
// the docs do not name all values, and a placeholder like {{HOMEPAGE_VAR_X}} is possible anywhere.
import { Fragment, useId, useRef, useState } from "react";
import { ChevronDown, Pencil, X } from "lucide-react";
import { isBadSwitch, isPlaceholder, listItem, listItems, listText } from "@hpe/core";
import type { OptionInfo } from "@hpe/core";
import { useT } from "./context";
import { IconButton, MenuItem, Popover, Select, Switch, TextInput, cx } from "./ui";

const OWN = "\u0000own";
const linkCls = "text-xs text-accent hover:underline";

/** Time zones the browser knows; the docs name none */
let zones: string[] | undefined;
export const timeZones = (): string[] => (zones ??= (() => { try { return Intl.supportedValuesOf("timeZone"); } catch { return []; } })());

interface FieldProps { value: string; onChange: (v: string) => void; label?: string }

/** One of a list. `empty`: no value is allowed; it shows as `def`, which is then not written, or as a choice of its own if there is none. Without it the empty value is only there while it is set. */
export function ListField({ value, onChange, label, values, def, empty, sample }: FieldProps & { values: string[]; def?: string; empty?: boolean; sample?: (v: string) => string | undefined }) {
  const t = useT();
  const [own, setOwn] = useState(false);
  const known = !value || values.includes(value) || isPlaceholder(value);
  /* samples that all look the same explain nothing */
  const samples = new Map(values.map((v) => [v, sample?.(v)])), differ = new Set(samples.values()).size > 1;
  const text = (v: string) => { const s = differ && samples.get(v); return v + (s ? ` – ${s}` : ""); };
  return (
    <>
      {own
        ? <TextInput mono autoFocus value={value} onChange={(e) => onChange(e.target.value)} aria-label={label} />
        : (
          <Select mono value={value || (empty && def) || ""} aria-label={label} onChange={(e) => (e.target.value === OWN ? setOwn(true) : onChange(empty && e.target.value === def ? "" : e.target.value))}>
            {(empty ? !def : !value) && <option value="">{empty ? t("opt.empty") : t("opt.choose")}</option>}
            {values.map((v) => <option key={v} value={v}>{text(v)}</option>)}
            {value && !values.includes(value) && <option value={value}>{value}</option>}
            <option value={OWN}>{t("opt.own")}</option>
          </Select>
        )}
      {!known && <p className="mt-1 text-xs text-muted">{t("opt.unknown")}</p>}
      {own && <button type="button" className={cx(linkCls, "mt-1")} onClick={() => setOwn(false)}>{t("opt.back")}</button>}
    </>
  );
}

/** Text with a list of suggestions. A suggestion that ends with a colon waits for the rest. */
function FreeField({ value, onChange, label, values }: FieldProps & { values: string[] }) {
  const t = useT();
  const input = useRef<HTMLInputElement>(null);
  const unfinished = useRef(false);
  return (
    <div className="relative">
      <TextInput mono ref={input} value={value} onChange={(e) => onChange(e.target.value)} aria-label={label} className="pr-9" />
      <div className="absolute right-0.5 top-0.5">
        <Popover className="!max-h-72" onCloseAutoFocus={(e) => { if (unfinished.current) { e.preventDefault(); input.current?.focus(); unfinished.current = false; } }} trigger={<IconButton size="sm" label={t("opt.suggestions")}><ChevronDown size={15} aria-hidden="true" /></IconButton>}>
          {(close) => values.map((v) => (
            <MenuItem key={v} className="font-mono" aria-current={v === value} onClick={() => { unfinished.current = v.endsWith(":"); onChange(v); close(); }}>
              {v}
            </MenuItem>
          ))}
        </Popover>
      </div>
    </div>
  );
}

function SwitchField({ value, onChange, label }: FieldProps) {
  const t = useT();
  const plain = /^(true|false)$/.test(value);
  const [own, setOwn] = useState(false);
  const last = useRef("true");
  if (plain) last.current = value;
  if (plain && !own) return (
    <div className="flex h-9 items-center gap-1">
      <Switch bare label={label ?? ""} checked={value === "true"} onCheckedChange={(on) => onChange(String(on))} />
      <IconButton size="sm" label={t("opt.ownFor", { field: label ?? "" })} onClick={() => setOwn(true)}><Pencil size={14} aria-hidden="true" /></IconButton>
    </div>
  );
  return (
    <>
      <TextInput mono autoFocus={own} value={value} placeholder="true / false" onChange={(e) => { setOwn(true); onChange(e.target.value); }} aria-label={label} className={cx(isBadSwitch(value) && "border-warn")} />
      <button type="button" className={cx(linkCls, "mt-1")} onClick={() => { setOwn(false); if (!plain) onChange(last.current); }}>{t("opt.back")}</button>
    </>
  );
}

/** Text sizes of homepage's info widgets in px, smallest first. Its class for md does not exist in Tailwind, so the text keeps the size of the page. */
const TEXT_SIZES: Record<string, number> = { xs: 12, sm: 14, md: 16, lg: 18, xl: 20, "2xl": 24, "3xl": 30, "4xl": 36 };
export const textSize = (size: string): number => TEXT_SIZES[size] ?? TEXT_SIZES.md;

/** Slider for a text size. A value that is no step of it stays in the list. */
function SizeField({ value, onChange, label, values }: FieldProps & { values: string[] }) {
  const t = useT();
  const [own, setOwn] = useState(false);
  const steps = Object.keys(TEXT_SIZES), at = steps.indexOf(value);
  if (own) return (
    <>
      <TextInput mono autoFocus value={value} onChange={(e) => onChange(e.target.value)} aria-label={label} />
      <button type="button" className={cx(linkCls, "mt-1")} onClick={() => setOwn(false)}>{t("opt.back")}</button>
    </>
  );
  if (at < 0) return <ListField value={value} onChange={onChange} label={label} values={values} />;
  const text = `${value} · ${textSize(value)} px`;
  return (
    <div className="flex h-9 items-center gap-1">
      <input type="range" min={0} max={steps.length - 1} step={1} value={at} aria-label={label} aria-valuetext={text} onChange={(e) => onChange(steps[Number(e.target.value)])}
        className="range min-w-0 flex-1" style={{ ["--at" as string]: `${(at / (steps.length - 1)) * 100}%` }} />
      <span className="w-8 shrink-0 text-right font-mono text-sm text-fg-2" title={text}>{value}</span>
      <IconButton size="sm" label={t("opt.ownFor", { field: label ?? "" })} onClick={() => setOwn(true)}><Pencil size={14} aria-hidden="true" /></IconButton>
    </div>
  );
}

/** Several values: known ones to switch on and off, any other typed in. Text that is no plain list stays text. */
function MultiField({ value, onChange, label, values, name }: FieldProps & { values: string[]; name: string }) {
  const t = useT();
  const id = useId();
  const [own, setOwn] = useState(false);
  const [text, setText] = useState("");
  const items = listItems(value);
  if (own || !items) return (
    <>
      <TextInput mono autoFocus={own} value={value} onChange={(e) => { setOwn(true); onChange(e.target.value); }} aria-label={label} />
      {items && <button type="button" className={cx(linkCls, "mt-1")} onClick={() => setOwn(false)}>{t("opt.back")}</button>}
    </>
  );
  const has = (v: string) => items.some((x) => x.text === v);
  const set = (next: typeof items) => onChange(listText(next, name, value));
  /* numbers stay numbers where the others are, elsewhere they are text like the rest */
  const isText = items.some((x) => isNaN(Number(x.raw)));
  const add = (v: string) => { if (v && !has(v)) set([...items, { text: v, raw: listItem(v, isText) }]); };
  const take = () => { add(text.trim()); setText(""); };
  const chip = "inline-flex min-h-7 max-w-full items-center gap-1 break-all rounded-lg border px-2 text-left font-mono text-[0.8125rem]";
  return (
    <div role="group" aria-label={label}>
      <div className="flex flex-wrap gap-1.5">
        {values.map((v) => (
          <button key={v} type="button" aria-pressed={has(v)} onClick={() => (has(v) ? set(items.filter((x) => x.text !== v)) : add(v))}
            className={cx(chip, has(v) ? "border-accent bg-accent/15 text-fg" : "border-line-soft text-muted hover:border-accent hover:text-fg")}>{v}</button>
        ))}
        {items.map((x, i) => values.includes(x.text) ? null : (
          <span key={i} className={cx(chip, "border-accent bg-accent/15 text-fg")}>{x.text}
            <button type="button" aria-label={t("opt.remove", { value: x.text })} title={t("opt.remove", { value: x.text })} className="-mr-1 rounded p-1 text-muted hover:text-fg" onClick={() => set(items.filter((_, j) => j !== i))}><X size={12} aria-hidden="true" /></button>
          </span>
        ))}
      </div>
      <div className={cx("flex items-center gap-1", (values.length > 0 || items.length > 0) && "mt-1.5")}>
        <TextInput mono id={id} value={text} placeholder={t("opt.addValue")} aria-label={`${label ?? name}: ${t("opt.addValue")}`} onChange={(e) => setText(e.target.value)} onBlur={take}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); take(); } }} />
        <IconButton size="sm" label={t("opt.asText")} onClick={() => setOwn(true)}><Pencil size={14} aria-hidden="true" /></IconButton>
      </div>
      {!items.length && <p className="mt-1 text-xs text-warn">{t("opt.noneChosen")}</p>}
    </div>
  );
}

const DefaultNote = ({ value }: { value: string }) => <p className="mt-1 text-xs text-muted">{useT()("opt.defaultIs", { value })}</p>;

/** The field for an option of a widget with its default below, null if there is nothing to choose from. */
export function optionField(name: string, info: OptionInfo | undefined, p: FieldProps, sample?: (v: string) => string | undefined) {
  const values = info?.v ?? (/^(.*\.)?timezone$/i.test(name) && info ? timeZones() : []);
  if (!info) return null;
  if (info.k === "switch") return <SwitchField key={name} {...p} />;
  if (info.k === "multi") return <MultiField key={name} {...p} name={name} values={values} />;
  if (!values.length) return null;
  const field = name === "text_size" ? <SizeField {...p} values={values} /> : info.k === "list" ? <ListField {...p} values={values} sample={sample} /> : <FreeField {...p} values={values} />;
  return <Fragment key={name}>{field}{info.d && <DefaultNote value={info.d} />}</Fragment>;
}

/** The rows with this option changed in its place, new at the top; without it when the value is empty. */
export function withOption(rows: Array<[string, string]>, key: string, value: string): Array<[string, string]> {
  if (!value) return rows.filter(([k]) => k !== key);
  return rows.some(([k]) => k === key) ? rows.map((r) => (r[0] === key ? [key, value] : r)) : [[key, value], ...rows];
}

/* ---------------------- Date and time ---------------------- */

/** How homepage's clock shows the options of `format`; null if one is empty or not valid or they do not go together: homepage then fails to draw the widget. */
export function clockSample(rows: Array<[string, string]>, language: string, now = new Date()): string | null {
  const format: Record<string, unknown> = {};
  for (const [k, v] of rows) if (k.startsWith("format.") && !isPlaceholder(v)) format[k.slice(7)] = v === "true" ? true : v === "false" ? false : v;
  const own = rows.find(([k]) => k === "locale")?.[1];
  try { return new Intl.DateTimeFormat(own === undefined || isPlaceholder(own) ? language || "en" : own, format).format(now); } catch { return null; }
}

/** What one value of an option of `format` looks like. The time is fixed: h11 to h24 only all differ in the hour after midnight, "numeric" and "2-digit" only below 10. */
export function clockValueSample(rows: Array<[string, string]>, key: string, value: string, language: string): string | undefined {
  const cycle = key === "format.hourCycle";
  const beside = cycle ? ["locale"] : ["locale", "format.hourCycle", "format.hour12", "format.timeZone"];
  const shown: Array<[string, string]> = [...rows.filter(([k]) => beside.includes(k)), ...(cycle ? [["format.timeStyle", "short"] as [string, string]] : []), [key, value]];
  return clockSample(shown, language, new Date(2026, 0, 5, cycle ? 0 : 9, 7, 3)) ?? undefined;
}

/** Options of Intl.DateTimeFormat. It ignores any other name without an error. */
const INTL = ["dateStyle", "timeStyle", "hourCycle", "hour12", "weekday", "era", "year", "month", "day", "dayPeriod", "hour", "minute", "second", "fractionalSecondDigits", "timeZoneName", "timeZone", "calendar", "numberingSystem", "localeMatcher", "formatMatcher"];

/** An option of the clock that has no effect under this name: the right name, "" if there is none. Undefined if nothing is wrong. */
export function clockMisplaced(key: string): string | undefined {
  if (key === "format.locale") return "locale";
  if (INTL.includes(key)) return `format.${key}`;
  return /^format\../.test(key) && !INTL.includes(key.slice(7)) ? "" : undefined;
}
