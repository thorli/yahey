import React from 'react';
import * as TabsPrimitive from '@radix-ui/react-tabs';
import { t } from '../static-t';
import { cx } from './Primitives';

/* -------------------------------------------------------------------- Tabs */

export interface TabItem {
  value: string;
  label: string;
  /** Dot on the tab: something is set in this area. */
  marked?: boolean;
}

export function Tabs({ value, onValueChange, items, children, className }: {
  value: string; onValueChange: (v: string) => void; items: TabItem[]; children: React.ReactNode; className?: string;
}) {
  return (
    <TabsPrimitive.Root value={value} onValueChange={onValueChange} className={className}>
      <TabsPrimitive.List className="flex gap-1 overflow-x-auto overflow-y-hidden border-b border-line-soft px-1 [scrollbar-width:thin]" aria-label={t("nav.areas")}>
        {items.map((it) => (
          <TabsPrimitive.Trigger
            key={it.value}
            value={it.value}
            className={cx(
              /* selected: accent color and 3 px bar that sits flush on the divider line below */
              'relative whitespace-nowrap px-3 py-2 text-sm font-medium text-muted transition-colors',
              'after:absolute after:inset-x-0 after:bottom-0 after:h-[3px] after:rounded-t-[3px]',
              'hover:text-fg data-[state=active]:text-accent data-[state=active]:after:bg-accent',
            )}
          >
            {it.label}
            {it.marked && (
              <span className="ml-1.5 inline-block h-2 w-2 rounded-full bg-accent align-middle" title={t("ui.configured")}>
                <span className="sr-only"> ({t("ui.configured")})</span>
              </span>
            )}
          </TabsPrimitive.Trigger>
        ))}
      </TabsPrimitive.List>
      {children}
    </TabsPrimitive.Root>
  );
}
export const TabPanel = ({ value, children }: { value: string; children: React.ReactNode }) => (
  <TabsPrimitive.Content value={value} className="pt-4 focus:outline-none">{children}</TabsPrimitive.Content>
);
