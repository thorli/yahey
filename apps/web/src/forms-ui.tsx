// Building blocks of the forms in the panel. Labels in normal case,
// fields 36 px high with 8 px rounding, Fira Sans for text and Fira Code only for technical values.
// Inputs, switches and buttons come from ./ui, only what the forms alone need lives here.
import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import type { InputHTMLAttributes, ReactNode } from "react";
import { Eye, EyeOff, Trash2, Link2, Search, X } from "lucide-react";
import { isBadSwitch, isPlainSecret, isSecretKey } from '@hpe/core';
import type { OptionInfo, Pair } from '@hpe/core';
import { optionField } from './option-ui';
import { SecretNote } from './secret-ui';
import { useT } from './context';
import { IconButton, Switch, TextInput, controlBase, cx } from './ui';


/* ---------------------- UI parts ---------------------- */

/* Labels are YAML keys (href, icon, ping …); their values are technical and appear in Fira Code.
   Human-readable fields (title, description …) stay in Fira Sans. */
const HUMAN_KEYS = new Set(["title", "description", "instanceName", "abbr", "label", "prefix", "suffix"]);
const FieldMono = React.createContext(false);

/** A long name may break before a capital letter */
const breakable = (name: string) => name.split(/(?=[A-Z])/).flatMap((part, i) => (i ? [<wbr key={i} />, part] : [part]));

/** Labeled field that wraps its control. Technical keys (href, icon …) set the field in Fira Code. */
export const FormField = ({ label, hint, children }: { label: ReactNode; hint?: ReactNode; children?: ReactNode }) => {
  const mono = typeof label === "string" && /^[a-z][A-Za-z0-9]*$/.test(label) && !HUMAN_KEYS.has(label);
  return (
    <FieldMono.Provider value={mono}>
      <label className="block mb-4">
        <span className="block text-sm font-medium text-fg mb-1">{mono ? breakable(label) : label}</span>
        {children}
        {hint && <span className="block text-[0.8125rem] leading-snug text-muted mt-1">{hint}</span>}
      </label>
    </FieldMono.Provider>
  );
};

/* inputBase: base style without width (for rows with fixed widths); inputCls fills the width. */
export const inputBase = cx(controlBase, "border-line h-9 px-2.5");
export const inputCls = "w-full " + inputBase;
export const textareaCls = cx("w-full", controlBase, "border-line px-2.5 py-2 font-mono");
/* Button for "+ add" and similar actions in the panel */
export const addBtn = "inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 text-sm font-medium text-fg-2 transition-colors hover:border-accent hover:text-fg";
/* Small button for a suggestion (e.g. "+ url") */
export const chipBtn = "h-7 rounded-lg border border-line-soft px-2 font-mono text-[0.8125rem] text-muted transition-colors hover:border-accent hover:text-fg";
/** `fresh`: an option the docs added since this version was made */
export const chipClass = (fresh: boolean) => (fresh ? chipBtn.replace("border-line-soft", "border-success") : chipBtn);
/* Bordered section inside a form */
export const cardCls = "rounded-lg border border-line-soft p-3";

/** Input field; in a technical field (see FormField) in Fira Code */
export const Input = ({ className, ...p }: InputHTMLAttributes<HTMLInputElement>) => {
  const mono = React.useContext(FieldMono);
  return <TextInput mono={mono} className={className} {...p} />;
};

/** Field for a secret: hidden until the eye is pressed. A placeholder ({{HOMEPAGE_VAR_X}}) is no secret and stays readable. */
export const SecretInput = ({ value, className, ...p }: InputHTMLAttributes<HTMLInputElement> & { value: string }) => {
  const t = useT();
  const [shown, setShown] = useState(false);
  const secret = isPlainSecret("key", value);
  return (
    <span className="relative block">
      <Input {...p} value={value} type={secret && !shown ? "password" : "text"} autoComplete="new-password" spellCheck={false} className={cx("pr-9", className)} />
      {secret && (
        <button type="button" aria-label={t("field.showSecret")} title={t("field.showSecret")} aria-pressed={shown} onClick={() => setShown((s) => !s)}
          className="absolute right-1 top-1 flex h-7 w-7 items-center justify-center rounded-md text-muted hover:bg-sunken hover:text-fg">{shown ? <EyeOff size={15} aria-hidden="true" /> : <Eye size={15} aria-hidden="true" />}</button>
      )}
    </span>
  );
};

export const Toggle = ({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: ReactNode }) => (
  <Switch checked={checked} onCheckedChange={onChange} label={label} hint={hint} />
);

/* Uniform style for headings of main and sub areas */
type TextProps = { children?: ReactNode; className?: string };

export const HeadText = ({ children, className = "" }: TextProps) => (
  <span className={`text-sm font-semibold text-fg ${className}`}>{children}</span>
);


/* Head of a tab: hint on the left, docs link on the right, the fields below. The tab name replaces a title. */
export const Block = ({ doc, hint, children }: { doc?: string; hint?: ReactNode; children?: ReactNode }) => {
  const t = useT();
  return (
    <div>
      {(hint || doc) && (
        <div className="mb-4 flex items-start justify-between gap-3">
          {hint ? <Hint>{hint}</Hint> : <span />}
          {doc && (
            <a href={doc} target="_blank" rel="noreferrer" className="flex shrink-0 items-center gap-1 text-[0.8125rem] text-accent hover:underline">
              <Link2 size={12} /> {t("sec.docs")}
            </a>
          )}
        </div>
      )}
      {children}
    </div>
  );
};


export const SubHead = ({ children, className = "mb-1" }: TextProps) => (
  <div className={className}><HeadText>{children}</HeadText></div>
);


/* Small subheading within an area, deliberately restrained */
export const MicroHead = ({ children, className = "mb-1" }: TextProps) => (
  <div className={`text-sm font-medium text-muted ${className}`}>{children}</div>
);

export const Hint = ({ children, className = "" }: TextProps) => (
  <p className={`text-[0.8125rem] leading-snug text-muted ${className}`}>{children}</p>
);

/* Icon button in the panel: 32 px, no border, 8 px rounding */
export const IconBtn = ({ title, onClick, children, danger = false }: { title: string; onClick?: () => void; children?: ReactNode; danger?: boolean }) => (
  <IconButton size="sm" label={title} onClick={onClick} className={danger ? "!text-danger" : undefined}>{children}</IconButton>
);

/* Shows only one section in the panel (settings category). Without a filter all appear with a title. */
export const SectionFilter = React.createContext<string | null>(null);
/* Link to the matching page of the homepage docs */
export const DocLink = ({ href }: { href: string }) => {
  const t = useT();
  return (
    <a href={href} target="_blank" rel="noreferrer" className="flex shrink-0 items-center gap-1 text-[0.8125rem] text-accent hover:underline">
      <Link2 size={12} aria-hidden="true" /> {t("sec.docs")}
    </a>
  );
};

export const Section = ({ title, children, right, id, doc, intro }: { title: ReactNode; children?: ReactNode; right?: ReactNode; id?: string; doc?: string; intro?: ReactNode }) => {
  const filter = React.useContext(SectionFilter);
  if (filter && id !== filter) return null;
  const tools = (right || doc) ? <div className="flex items-center gap-3">{doc && <DocLink href={doc} />}{right}</div> : null;
  return (
    <div className="mb-4">
      {filter ? ((tools || intro) ? (
        <div className="mb-3 flex items-start justify-between gap-3">
          {intro && <p className="text-[0.8125rem] leading-snug text-muted">{intro}</p>}
          {tools && <div className="ml-auto shrink-0 whitespace-nowrap">{tools}</div>}
        </div>
      ) : null) : (
        <>
          <div className="mb-2 flex items-center justify-between gap-2">
            <HeadText>{title}</HeadText>{tools}
          </div>
          {intro && <p className="mb-3 text-[0.8125rem] leading-snug text-muted">{intro}</p>}
        </>
      )}
      {children}
    </div>
  );
};

export interface ComboOption { value: string; label: string; detail?: string }
const comboNorm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
/** Options whose label, value or detail contains the query (case, spaces and punctuation ignored); labels that start with it come first. */
export function comboMatches(options: ComboOption[], query: string): ComboOption[] {
  const q = comboNorm(query);
  if (!q) return options;
  const hit = options.filter((o) => [o.label, o.value, o.detail ?? ""].some((x) => comboNorm(x).includes(q)));
  return [...hit.filter((o) => comboNorm(o.label).startsWith(q)), ...hit.filter((o) => !comboNorm(o.label).startsWith(q))];
}

/**
 * Search field with its result list right below (ARIA combobox): typing narrows the list, arrow keys move, Enter chooses.
 * `value` is the text shown while the list is closed. `custom` offers the typed text itself as a choice and returns its label.
 */
export function Combobox({ value, options, onPick, placeholder, mono, custom, label }: {
  value: string; options: ComboOption[]; onPick: (value: string) => void; placeholder?: string; mono?: boolean;
  custom?: (text: string) => string; label: string;
}) {
  const t = useT();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const typed = text.trim();
  const matches = useMemo(() => comboMatches(options, text), [options, text]);
  const found = matches.length;
  /* the typed text itself as the last row, unless it already is one of the options */
  const rows = custom && typed && !options.some((o) => o.value === typed) ? [...matches, { value: typed, label: custom(typed) } as ComboOption] : matches;
  useEffect(() => { listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" }); }, [active, open]);
  const pick = (v: string) => { onPick(v); setOpen(false); setText(""); };
  const mark = (s: string) => {
    const at = typed ? s.toLowerCase().indexOf(typed.toLowerCase()) : -1;
    return at < 0 ? s : <>{s.slice(0, at)}<mark className="rounded-sm bg-accent/30 text-inherit">{s.slice(at, at + typed.length)}</mark>{s.slice(at + typed.length)}</>;
  };
  const shown = open ? text : value;
  return (
    <div className="relative">
      <Search size={15} aria-hidden="true" className="pointer-events-none absolute left-2.5 top-[0.6875rem] text-muted" />
      <input role="combobox" aria-label={label} aria-expanded={open} aria-controls={id} aria-autocomplete="list" autoComplete="off" spellCheck={false}
        aria-activedescendant={open && rows[active] ? `${id}-${active}` : undefined}
        value={shown} placeholder={(open && value) || placeholder}
        onFocus={() => { setText(""); setActive(0); setOpen(true); }}
        onMouseDown={() => setOpen(true)} // a click on the already focused field brings no focus event
        onBlur={() => setOpen(false)}
        onChange={(e) => { setText(e.target.value); setActive(0); setOpen(true); }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            if (!open) setOpen(true);
            else if (rows.length) setActive((a) => (a + (e.key === "ArrowDown" ? 1 : rows.length - 1)) % rows.length);
          } else if (e.key === "Enter" && open) { e.preventDefault(); if (rows[active]) pick(rows[active].value); }
          else if (e.key === "Escape" && open) { e.preventDefault(); e.stopPropagation(); setOpen(false); }
        }}
        className={cx(inputCls, "pl-8 pr-9", mono && "font-mono")} />
      {shown && (
        <button type="button" aria-label={t("combo.clear")} title={t("combo.clear")}
          onMouseDown={(e) => e.preventDefault() /* keeps the focus in the field */}
          onClick={(e) => {
            if (open) { setText(""); setActive(0); return; }
            onPick("");
            if (!e.detail) (e.currentTarget.parentElement?.querySelector("input"))?.focus(); // by keyboard: the button goes away, the focus must not
          }}
          className="absolute right-1 top-1 flex h-7 w-7 items-center justify-center rounded-md text-muted hover:bg-sunken hover:text-fg"><X size={14} aria-hidden="true" /></button>
      )}
      {open && (
        <div onMouseDown={(e) => e.preventDefault() /* keeps the focus in the field: the list stays open while its scrollbar is dragged */}
          className="absolute left-0 right-0 top-full z-30 mt-1 overflow-hidden rounded-lg border border-line bg-surface text-fg shadow-pop">
          <p className="border-b border-line-soft px-2.5 py-1.5 text-xs text-muted" aria-live="polite">
            {found ? t("combo.count", { n: found, total: options.length }) : t("combo.none")}
          </p>
          <div ref={listRef} id={id} role="listbox" aria-label={label} className="max-h-56 overflow-auto">
            {rows.map((o, i) => (
              <div key={o.value + "|" + i} id={`${id}-${i}`} role="option" aria-selected={i === active}
                onMouseDown={(e) => { e.preventDefault(); pick(o.value); }} onMouseMove={() => { if (i !== active) setActive(i); }}
                className={cx("flex cursor-pointer items-center gap-2 px-2.5 py-1.5 text-sm", i === active && "bg-accent/15")}>
                <span className={cx("max-w-full shrink-0 truncate", mono && i < found && "font-mono")}>{i < found ? mark(o.label) : o.label}</span>
                {o.detail && <span className={cx("ml-auto min-w-0 truncate pl-2 text-xs text-muted", !mono && "font-mono")}>{o.detail}</span>}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/** `flag` returns a short remark for a key that needs attention; the row then shows it below, with a warning border.
    `secret`: every value is one, otherwise the key decides. `of` tells what the rows belong to, for the name of a placeholder.
    `taken`: names that are in use outside these rows. `spec`: what is known about a key. A known one is a title, and its values decide the field. `sample` shows what a value looks like, `hint` explains a known key. */
export function KeyValueRows({ rows, onChange, keyPlaceholder = "key", valuePlaceholder = "value", flag, secret, of, spec, sample, hint, taken = [] }: { hint?: (key: string) => string | undefined; of: string; taken?: string[]; spec?: (key: string) => OptionInfo | undefined; sample?: (key: string, value: string) => string | undefined; rows: Pair[]; onChange: (rows: Pair[]) => void; keyPlaceholder?: string; valuePlaceholder?: string; flag?: (key: string) => string | undefined; secret?: boolean }) {
  const t = useT();
  /* the row whose name is being typed: it must not turn into a title on the way to a longer name */
  const [naming, setNaming] = useState<number | null>(null);
  const width = spec ? "w-[38%]" : "w-[42%]";
  return (
    <div className="space-y-2">
      {rows.map(([k, v], i) => {
        const known = naming === i ? undefined : spec?.(k), bad = known?.k === "switch" && isBadSwitch(v);
        const twice = !!k && (taken.includes(k) || rows.findIndex(([x]) => x === k) < i);
        const note = twice ? t("kv.duplicate") : bad ? t("kv.badSwitch") : naming === i ? undefined : flag?.(k);
        const help = known && hint?.(k);
        const Value = secret || isSecretKey(k) ? SecretInput : Input;
        const set = (value: string) => onChange(rows.map((r, j) => (j === i ? [k, value] as Pair : r)));
        const label = t("kv.value", { key: k || String(i + 1) });
        return (
        <div key={i}>
        <div className="flex items-start gap-1.5">
          {known ? <span className={cx(width, "min-w-0 py-2 break-words font-mono text-sm leading-snug text-fg")}>{breakable(k)}</span> : <input value={k} autoFocus={!k} onFocus={() => setNaming(i)} onBlur={() => setNaming(null)} onChange={(e) => onChange(rows.map((r, j) => (j === i ? [e.target.value, v] as Pair : r)))} placeholder={keyPlaceholder} aria-label={t("kv.key", { n: i + 1 })}
            className={cx(inputBase, width, "min-w-0 font-mono", note && "border-warn")} />}
          <div className="min-w-0 flex-1">
            {(Value === Input && optionField(k, known, { value: v, onChange: set, label }, sample && ((x) => sample(k, x))))
              || <Value key={k} value={v} onChange={(e) => set(e.target.value)} placeholder={valuePlaceholder} aria-label={label} className="font-mono" />}
          </div>
          <IconBtn danger title={t("tip.deleteRow")} onClick={() => onChange(rows.filter((_, j) => j !== i))}><Trash2 size={15} /></IconBtn>
        </div>
        {help && <p className="mt-0.5 text-xs text-muted">{help}</p>}
        {note && <p className="mt-0.5 text-xs text-warn">{note}</p>}
        {isPlainSecret(secret ? "key" : k, v) && <SecretNote name={`${of} ${k}`} value={v} onMove={set} />}
        </div>
      ); })}
    </div>
  );
}
