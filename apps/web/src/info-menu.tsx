// The menu to add an info widget, opened from the structure and from the preview.
import type { ReactElement } from "react";
import { Boxes, Braces, ChartLine, Clock, CloudSun, Cpu, Gauge, Hand, HardDrive, Image, Search, Server, Wifi } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { INFO_WIDGETS, RIGHT_ALIGNED_INFO, newInfoWidget } from '@hpe/core';
import { useEditor, useT } from './context';
import { AREA_BAR, MenuItem, Popover, cx } from './ui';

const ICONS: Record<string, LucideIcon> = {
  customapi: Braces, datetime: Clock, glances: Server, greeting: Hand, kubernetes: Boxes, logo: Image, longhorn: HardDrive,
  openmeteo: CloudSun, openweathermap: CloudSun, weatherapi: CloudSun, resources: Cpu, search: Search, stocks: ChartLine, unifi_console: Wifi,
};
export function InfoIcon({ type, size = 16 }: { type: string; size?: number }) {
  const Icon = Object.hasOwn(ICONS, type) ? ICONS[type] : Gauge;
  return <Icon size={size} aria-hidden="true" className="shrink-0" />;
}

/** Display name of an info widget; unknown types keep their code name. */
export const infoLabel = (type: string) => INFO_WIDGETS.find((x) => x.type === type)?.label ?? type;

/** Opens the form of an info widget beside the structure */
export function useOpenInfo() {
  const { setNav, setInfoSel, setUi } = useEditor();
  return (id: string) => { setNav("dash"); setInfoSel(id); setUi({ collapsed: false }); };
}
export function useAddInfo() {
  const { setCfg } = useEditor();
  const open = useOpenInfo();
  return (type: string) => {
    const w = newInfoWidget(type);
    setCfg((c) => ({ ...c, infoWidgets: [...c.infoWidgets, w] }));
    open(w.id);
  };
}

export function InfoWidgetMenu({ trigger }: { trigger: ReactElement }) {
  const t = useT();
  const add = useAddInfo();
  const info = (type: string) => { const key = `info.type.${type}`, text = t(key); return text === key ? "" : text; }; // a widget from a catalog update has no text
  return (
    <Popover align="start" trigger={trigger} className="w-[27rem] max-w-[calc(100vw-1.5rem)] max-h-[var(--radix-popover-content-available-height)] overflow-y-auto">
      {(close) => [false, true].map((right) => (
        <section key={String(right)} aria-label={t(right ? "info.sideRight" : "info.sideLeft")}>
          <div className={cx(AREA_BAR, "my-1 rounded-md")}>{t(right ? "info.sideRight" : "info.sideLeft")}</div>
          {INFO_WIDGETS.filter((w) => RIGHT_ALIGNED_INFO.includes(w.type) === right).map((w) => (
            <MenuItem key={w.type} className="!py-1.5" onClick={() => { close(); add(w.type); }}>
              <InfoIcon type={w.type} />
              <span className="min-w-0"><span className="mr-2 font-medium">{w.label}</span><span className="text-[0.8125rem] text-muted">{info(w.type)}</span></span>
            </MenuItem>
          ))}
        </section>
      ))}
    </Popover>
  );
}
