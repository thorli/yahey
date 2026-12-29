import React, { createContext, useCallback, useContext, useRef, useState } from 'react';
import { Button } from './Primitives';
import { Dialog } from './Overlays';

export interface ConfirmOptions {
  title: string;
  message: React.ReactNode;
  confirmLabel: string;
  cancelLabel: string;
  /** Default: true (red button). */
  danger?: boolean;
}
type Ask = (o: ConfirmOptions) => Promise<boolean>;

const Ctx = createContext<Ask>(() => Promise.resolve(false));

/** Provides `useConfirm()`: a custom dialog instead of window.confirm. */
export function ConfirmProvider({ children }: { children: React.ReactNode }) {
  const [opts, setOpts] = useState<ConfirmOptions | null>(null);
  const resolver = useRef<((v: boolean) => void) | null>(null);

  const ask = useCallback<Ask>((o) => new Promise<boolean>((resolve) => {
    resolver.current = resolve;
    setOpts(o);
  }), []);

  const finish = (v: boolean) => {
    resolver.current?.(v);
    resolver.current = null;
    setOpts(null);
  };

  return (
    <Ctx.Provider value={ask}>
      {children}
      <Dialog
        open={!!opts}
        onOpenChange={(open) => { if (!open) finish(false); }}
        title={opts?.title ?? ''}
        size="sm"
        footer={opts && (
          <>
            <Button autoFocus onClick={() => finish(false)}>{opts.cancelLabel}</Button>
            <Button variant={opts.danger === false ? 'primary' : 'danger'} onClick={() => finish(true)}>{opts.confirmLabel}</Button>
          </>
        )}
      >
        <p className="text-sm text-fg">{opts?.message}</p>
      </Dialog>
    </Ctx.Provider>
  );
}

export const useConfirm = () => useContext(Ctx);
