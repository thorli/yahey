import React, { forwardRef, useId } from 'react';
import * as SwitchPrimitive from '@radix-ui/react-switch';

export const cx = (...a: Array<string | false | null | undefined>) => a.filter(Boolean).join(' ');

/** Heading bar of an area in a list, such as Structure, Settings and Check */
export const AREA_BAR = 'bg-fg/[0.06] px-3 py-2 text-sm font-semibold text-fg';

/* ---------------------------------------------------------------- Buttons */

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
type Size = 'md' | 'sm';

const variants: Record<Variant, string> = {
  primary: 'bg-accent-strong text-on-accent border border-transparent hover:brightness-110',
  secondary: 'bg-surface text-fg border border-line hover:border-accent',
  ghost: 'bg-transparent text-fg-2 border border-transparent hover:bg-surface hover:text-fg',
  danger: 'bg-transparent text-danger border border-danger/50 hover:bg-danger/10',
};
const sizes: Record<Size, string> = { md: 'h-9 px-3 gap-2', sm: 'h-8 px-2.5 gap-1.5' };

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
}
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', size = 'md', className, type = 'button', ...rest }, ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      className={cx(
        'inline-flex items-center justify-center rounded-lg text-sm font-medium whitespace-nowrap transition-colors',
        'disabled:opacity-45 disabled:pointer-events-none',
        variants[variant], sizes[size], className,
      )}
      {...rest}
    />
  );
});

export interface IconButtonProps extends Omit<ButtonProps, 'children'> {
  /** Required: name for screen readers and tooltip text. */
  label: string;
  children: React.ReactNode;
}
export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { label, size = 'md', variant = 'ghost', className, children, ...rest }, ref,
) {
  return (
    <Button
      ref={ref}
      aria-label={label}
      title={label}
      variant={variant}
      size={size}
      className={cx(size === 'md' ? 'w-9 !px-0' : 'w-8 !px-0', className)}
      {...rest}
    >
      {children}
    </Button>
  );
});

/* ----------------------------------------------------------------- Fields */

/** Shared style of all input fields (without width and border color), also for the forms in the panel */
export const controlBase =
  'rounded-lg border bg-sunken text-fg text-sm placeholder:text-faint transition-colors ' +
  'focus:outline-none focus:border-accent focus:ring-2 focus:ring-accent/35 disabled:opacity-50';
export const controlState = (invalid?: boolean) => (invalid ? 'border-danger' : 'border-line');

export interface FieldShellProps {
  label: string;
  hint?: React.ReactNode;
  error?: React.ReactNode;
  className?: string;
  /** Renders the control with the matching id and aria association. */
  children: (p: { id: string; 'aria-describedby'?: string; 'aria-invalid'?: boolean }) => React.ReactNode;
}
export function Field({ label, hint, error, className, children }: FieldShellProps) {
  const id = useId();
  const noteId = hint || error ? `${id}-note` : undefined;
  return (
    <div className={cx('mb-4', className)}>
      <label htmlFor={id} className="block text-sm font-medium text-fg mb-1">{label}</label>
      {children({ id, 'aria-describedby': noteId, 'aria-invalid': error ? true : undefined })}
      {(error || hint) && (
        <p id={noteId} className={cx('mt-1 text-xs', error ? 'text-danger' : 'text-muted')}>{error || hint}</p>
      )}
    </div>
  );
}

type InputExtra = { mono?: boolean; invalid?: boolean };
export const TextInput = forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement> & InputExtra>(
  function TextInput({ mono, invalid, className, ...rest }, ref) {
    return <input ref={ref} className={cx('w-full', controlBase, controlState(invalid), 'h-9 px-2.5', mono && 'font-mono', className)} {...rest} />;
  },
);
/** Values of the options in a list */
const optionValues = (children: React.ReactNode): string[] => React.Children.toArray(children).flatMap((c) =>
  !React.isValidElement<{ value?: unknown; children?: React.ReactNode }>(c) ? [] : c.type === 'option' ? [String(c.props.value ?? c.props.children ?? '')] : optionValues(c.props.children));
/** A value that is not in the list is shown as it is: it may come from a file and must not look like another one. */
export const Select = forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement> & InputExtra>(
  function Select({ mono, invalid, className, children, ...rest }, ref) {
    return <select ref={ref} className={cx('w-full', controlBase, controlState(invalid), 'h-9 px-2', mono && 'font-mono', className)} {...rest}>
      {children}
      {typeof rest.value === 'string' && rest.value && !optionValues(children).includes(rest.value) && <option value={rest.value}>{rest.value}</option>}
    </select>;
  },
);
/* ------------------------------------------------------------ Switches */

/** `bare`: only the switch, where the label already stands beside it */
export function Switch({ checked, onCheckedChange, label, hint, disabled, bare }: {
  checked: boolean; onCheckedChange: (v: boolean) => void; label: string; hint?: React.ReactNode; disabled?: boolean; bare?: boolean;
}) {
  const id = useId();
  const control = (
      <SwitchPrimitive.Root
        id={id}
        checked={checked}
        onCheckedChange={onCheckedChange}
        disabled={disabled}
        aria-label={bare ? label : undefined}
        className="relative mt-0.5 h-6 w-11 shrink-0 rounded-full border border-line bg-slate-700 transition-colors data-[state=checked]:border-accent-strong data-[state=checked]:bg-accent-strong disabled:opacity-45"
      >
        <SwitchPrimitive.Thumb className="block h-4 w-4 translate-x-1 rounded-full bg-white shadow transition-transform data-[state=checked]:translate-x-6" />
      </SwitchPrimitive.Root>
  );
  if (bare) return control;
  return (
    <div className="mb-4 flex items-start gap-3">
      {control}
      <div>
        <label htmlFor={id} className="block cursor-pointer text-sm font-medium text-fg">{label}</label>
        {hint && <p className="text-[0.8125rem] leading-snug text-muted">{hint}</p>}
      </div>
    </div>
  );
}

/* ----------------------------------------------------------- Kleinteile */

export function Pill({ tone = 'neutral', children }: { tone?: 'neutral' | 'accent' | 'success' | 'warn' | 'danger'; children: React.ReactNode }) {
  const tones = {
    neutral: 'border-line-soft text-muted',
    accent: 'border-accent/50 text-accent',
    success: 'border-success/50 text-success',
    warn: 'border-warn/50 text-warn',
    danger: 'border-danger/50 text-danger',
  };
  return <span className={cx('inline-flex items-center gap-1 rounded-full border px-2 text-xs', tones[tone])}>{children}</span>;
}

export const Kbd = ({ children }: { children: React.ReactNode }) => (
  <kbd className="whitespace-nowrap rounded border border-line px-1.5 font-mono text-xs text-muted">{children}</kbd>
);
