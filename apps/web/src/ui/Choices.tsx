// Controls for the look of the dashboard: slider with fixed steps, picture tiles and colour swatches. All are native inputs, so keyboard and screen readers work as usual.
import { useId } from 'react';
import type { ReactNode } from 'react';
import { RotateCcw } from 'lucide-react';
import { IconButton, cx } from './Primitives';
import { t } from '../static-t';

/** Heading of a control: plain name, key in the file, present value and a button back to the default */
function ControlHead({ id, label, name, value, onReset }: { id: string; label: string; name: string; value?: ReactNode; onReset?: () => void }) {
  return (
    <div className="mb-1.5 flex min-h-8 items-center gap-2">
      <span id={id} className="text-sm font-medium text-fg">{label}</span>
      <span className="min-w-0 truncate font-mono text-xs text-muted">{name}</span>
      <span className="ml-auto shrink-0 text-sm text-fg-2">{value}</span>
      {onReset && <IconButton size="sm" label={t('look.reset', { name: label })} onClick={onReset}><RotateCcw size={14} aria-hidden="true" /></IconButton>}
    </div>
  );
}

const Note = ({ children }: { children?: ReactNode }) => (children ? <div className="mt-1 text-[0.8125rem] leading-snug text-muted">{children}</div> : null);

/** Slider over fixed steps. `index` is the shown step; the caller decides what a step writes, so just rendering never changes a value. */
export function StepSlider({ label, name, steps, index, value, onChange, onReset, disabled, ends, hint }: {
  label: string; name: string; steps: number; index: number; value: string; onChange: (index: number) => void; onReset?: () => void;
  disabled?: boolean; ends?: [string, string]; hint?: ReactNode;
}) {
  const id = useId();
  return (
    <div className="mb-5">
      <ControlHead id={id} label={label} name={name} value={value} onReset={onReset} />
      <input type="range" min={0} max={steps - 1} step={1} value={index} disabled={disabled} aria-labelledby={id} aria-valuetext={value}
        onChange={(e) => onChange(Number(e.target.value))} className="range" style={{ ['--at' as string]: `${(index / (steps - 1)) * 100}%` }} />
      {ends && <div aria-hidden="true" className="flex justify-between text-xs text-muted"><span>{ends[0]}</span><span>{ends[1]}</span></div>}
      <Note>{hint}</Note>
    </div>
  );
}

interface Choice { value: string; label: string; picture: ReactNode }

/** One of a few options as tiles, with a small picture of what each does */
export function TileChoice({ label, name, value, options, onChange, hint }: {
  label: string; name: string; value: string; options: Choice[]; onChange: (v: string) => void; hint?: ReactNode;
}) {
  const id = useId();
  return (
    <div className="mb-5" role="radiogroup" aria-labelledby={id}>
      <ControlHead id={id} label={label} name={name} />
      <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${options.length},minmax(0,1fr))` }}>
        {options.map((o) => (
          <label key={o.value} className={cx('relative flex cursor-pointer flex-col gap-1.5 rounded-lg border p-1.5 text-center text-[0.8125rem] leading-tight transition-colors focus-within:ring-2 focus-within:ring-accent',
            value === o.value ? 'border-accent bg-accent/15 font-medium text-fg' : 'border-line-soft text-fg-2 hover:border-accent')}>
            <input type="radio" name={id} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} className="absolute inset-0 cursor-pointer opacity-0" />
            <span aria-hidden="true" className="block h-14 overflow-hidden rounded-md">{o.picture}</span>
            <span className="flex flex-1 items-center justify-center">{o.label}</span>
          </label>
        ))}
      </div>
      <Note>{hint}</Note>
    </div>
  );
}

/** Palette as colour swatches; the name of the chosen one stands in the heading */
export function SwatchChoice({ label, name, value, options, onChange }: {
  label: string; name: string; value: string; options: Array<{ value: string; ground: string; dot: string }>; onChange: (v: string) => void;
}) {
  const id = useId();
  return (
    <div className="mb-5" role="radiogroup" aria-labelledby={id}>
      <ControlHead id={id} label={label} name={name} value={<span className="font-mono">{value}</span>} />
      <div className="grid grid-cols-[repeat(auto-fill,minmax(2rem,1fr))] gap-1.5">
        {options.map((o) => (
          <label key={o.value} title={o.value} style={{ background: o.ground }}
            className={cx('relative flex h-8 cursor-pointer items-center justify-center rounded-md border focus-within:ring-2 focus-within:ring-accent', value === o.value ? 'border-accent ring-2 ring-accent' : 'border-line hover:border-accent')}>
            <input type="radio" name={id} value={o.value} aria-label={o.value} checked={value === o.value} onChange={() => onChange(o.value)} className="absolute inset-0 cursor-pointer opacity-0" />
            <span aria-hidden="true" className={cx('rounded-full', value === o.value ? 'h-4 w-4' : 'h-3 w-3')} style={{ background: o.dot }} />
          </label>
        ))}
      </div>
    </div>
  );
}
