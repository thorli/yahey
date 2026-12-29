import React from 'react';
import { cx } from './Primitives';

export function Segmented<T extends string>({ label, value, onChange, options }: {
  label: string; value: T; onChange: (v: T) => void;
  options: Array<{ value: T; text: React.ReactNode; title: string }>;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-md border border-line-soft bg-sunken p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          title={o.title}
          aria-label={o.title}
          onClick={() => onChange(o.value)}
          className={cx(
            'inline-flex h-7 min-w-7 items-center justify-center rounded px-1.5 text-xs font-medium transition-colors',
            value === o.value ? 'bg-surface text-accent shadow-sm' : 'text-muted hover:text-fg',
          )}
        >
          {o.text}
        </button>
      ))}
    </div>
  );
}
