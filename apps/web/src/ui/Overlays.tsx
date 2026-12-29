import React from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { IconButton, cx } from './Primitives';
import { t } from '../static-t';

/* ------------------------------------------------------------------ Dialog */

const widths = { sm: 'max-w-md', md: 'max-w-xl', lg: 'max-w-3xl', xl: 'max-w-6xl' };

export interface DialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: React.ReactNode;
  size?: keyof typeof widths;
  children?: React.ReactNode;
  footer?: React.ReactNode;
  /** where the focus goes on closing; without preventDefault() back to where it was */
  onCloseAutoFocus?: (e: Event) => void;
}

/** Modal dialog with focus trap, Esc to close and a label for screen readers. */
export function Dialog({ open, onOpenChange, title, description, size = 'md', children, footer, onCloseAutoFocus }: DialogProps) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-40 bg-[rgb(var(--scrim))]" />
        <DialogPrimitive.Content
          onCloseAutoFocus={onCloseAutoFocus}
          className={cx(
            'fixed left-1/2 top-1/2 z-50 flex max-h-[90vh] w-[94vw] -translate-x-1/2 -translate-y-1/2 flex-col',
            'rounded-xl border border-line-soft bg-surface shadow-pop', widths[size],
          )}
          {...(description ? {} : { 'aria-describedby': undefined })}
        >
          <header className="flex items-start gap-3 border-b border-line-soft px-5 py-4">
            <div className="min-w-0 flex-1">
              <DialogPrimitive.Title className="text-lg font-semibold text-fg">{title}</DialogPrimitive.Title>
              {description && <DialogPrimitive.Description className="mt-0.5 text-sm text-muted">{description}</DialogPrimitive.Description>}
            </div>
            <DialogPrimitive.Close asChild>
              <IconButton label={t("dialog.close")} size="sm"><X size={16} /></IconButton>
            </DialogPrimitive.Close>
          </header>
          <div className="overflow-auto px-5 py-4">{children}</div>
          {footer && <footer className="flex flex-wrap justify-end gap-2 border-t border-line-soft px-5 py-3">{footer}</footer>}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
