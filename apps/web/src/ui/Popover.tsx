import React from 'react';
import * as PopoverPrimitive from '@radix-ui/react-popover';
import { cx } from './Primitives';

export interface PopoverProps {
  /** the triggering element (must be a button, is not wrapped) */
  trigger: React.ReactElement;
  children: React.ReactNode | ((close: () => void) => React.ReactNode);
  align?: 'start' | 'center' | 'end';
  className?: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** where the focus goes on closing; without preventDefault() back to the trigger */
  onCloseAutoFocus?: (e: Event) => void;
}

/** Popup on a button: Esc and a click outside close it, focus moves in and back. */
export function Popover({ trigger, children, align = 'end', className, open, onOpenChange, onCloseAutoFocus }: PopoverProps) {
  const [inner, setInner] = React.useState(false);
  const controlled = open !== undefined;
  const isOpen = controlled ? open : inner;
  const set = (v: boolean) => { if (!controlled) setInner(v); onOpenChange?.(v); };
  return (
    <PopoverPrimitive.Root open={isOpen} onOpenChange={set}>
      <PopoverPrimitive.Trigger asChild>{trigger}</PopoverPrimitive.Trigger>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          align={align}
          sideOffset={8}
          collisionPadding={12}
          onCloseAutoFocus={onCloseAutoFocus}
          className={cx('z-50 max-h-[var(--radix-popover-content-available-height)] w-72 overflow-y-auto rounded-xl border border-line bg-surface p-1.5 text-fg shadow-pop', className)}
        >
          {typeof children === 'function' ? children(() => set(false)) : children}
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}

/** Zeile in einem Aufklappfenster */
export const MenuItem = React.forwardRef<HTMLButtonElement | HTMLAnchorElement, React.ButtonHTMLAttributes<HTMLButtonElement> & { href?: string }>(
  function MenuItem({ href, children, className, ...rest }, ref) {
    const cls = cx('flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-sm text-fg hover:bg-sunken focus-visible:bg-sunken disabled:cursor-default disabled:text-faint disabled:hover:bg-transparent', className);
    return href
      ? <a ref={ref as React.Ref<HTMLAnchorElement>} href={href} target="_blank" rel="noreferrer" className={cls}>{children}</a>
      : <button ref={ref as React.Ref<HTMLButtonElement>} type="button" className={cls} {...rest}>{children}</button>;
  },
);

export const MenuLabel = ({ children }: { children: React.ReactNode }) => (
  <div className="px-2.5 pb-1 pt-2 text-xs font-medium uppercase tracking-wide text-muted">{children}</div>
);
export const MenuRule = () => <hr className="my-1.5 border-line-soft" />;
