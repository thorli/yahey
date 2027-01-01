// Forms in the detail panel: service, bookmark, group, info widget and settings.
import { useState, useMemo, useRef } from "react";
import { AlertTriangle, GripVertical, Plus, Trash2, ChevronUp, ChevronDown, Copy, Link2 } from "lucide-react";
import { breaksGroup, isLayoutOption, isPlainSecret, infoOptions, newOption, optionInfo, blockKeys, LANGUAGES, WIDGET_CATALOG, WIDGET_TYPES, DOC_SLUG_BY_TYPE, CATALOG_BY_TYPE, HEADER_TYPES, HL_LEVELS, HL_NUM_OPS, HL_STR_OPS, BODY_TYPES, GENERIC_PRESETS, isIconName, INFO_WIDGETS, childGroups, fieldMismatch, insertAfter, cloneMapping, cloneWidget, copyPairs, lostKeys, widgetPairs, newWidget, newHlRule, newHlField, newMapping, CA_FORMATS, CA_DISPLAY, CA_DATESTYLES, CA_RELSTYLES, CA_NUMERIC, CA_COLORS, newDockerServer, newProxmoxNode, moveTab, renameTab, tabsOf } from '@hpe/core';
import type { AdditionalField, Background, Bookmark, CatalogEntry, Config, DockerServer, Kubernetes, ProxmoxNode, DynamicMap, Group, HlField, HlRule, InfoWidget, Mapping, Pair, Quicklaunch, Service, Settings, Widget } from '@hpe/core';
import { useT, useEditor } from './context';
import type { CfgUpdate } from './context';
import { SecretNote } from './secret-ui';
import { DocLink, FormField, inputBase, inputCls, textareaCls, addBtn, chipBtn, chipClass, cardCls, Input, SecretInput, Toggle, HeadText, Block, SubHead, MicroHead, Hint, IconBtn, Section, KeyValueRows, SectionFilter, Combobox } from './forms-ui';
import { DragHandle, SortableBox, SortableList } from './dnd';
import { BackgroundControls, LayoutControls, LookControls } from './look-ui';
import { ArrangementPanel, TemplatesPanel } from './templates-ui';
import { IconField, useIconHint } from './icon-picker';
import { ImageList, ImagesError, ImagesPanel, UploadButton, useOwnImages } from './image-upload';
import { useAuth } from './auth';
import { localImageUrl } from './local-image';
import { LogPanel } from './log-ui';
import { ListField, clockMisplaced, clockSample, clockValueSample, withOption } from './option-ui';
import { Button, Select, Tabs, TabPanel, cx, useConfirm } from './ui';
import { DocCompare, freshOptions, useCatalog } from './catalog-ui';


/* ---------------------- Formulare ---------------------- */

/* Editor for block highlighting. According to the docs not supported for customapi. */
function HighlightEditor({ widget: w, cat, onChange }: { widget: Widget; cat?: CatalogEntry; onChange: (patch: Partial<Widget>) => void }) {
  const t = useT();
  const list = w.highlight || [];
  const patchField = (i: number, patch: Partial<HlField>) => onChange({ highlight: list.map((f, j) => (j === i ? { ...f, ...patch } : f)) });
  const patchRule = (i: number, ri: number, patch: Partial<HlRule>) => patchField(i, { rules: list[i].rules.map((r, j) => (j === ri ? { ...r, ...patch } : r)) });

  if (!list.length) {
    return (
      <button onClick={() => onChange({ highlight: [newHlField()] })}
        className={`${addBtn} mt-3 w-fit`}>+ {t("hl.section")}</button>
    );
  }
  return (
    <div className={`mt-3 ${cardCls}`}>
      <div className="mb-1 flex items-center justify-between">
        <HeadText>{t("hl.section")}</HeadText>
        <button onClick={() => onChange({ highlight: [...list, newHlField()] })}
          className={addBtn}><Plus size={14} /> {t("hl.addField")}</button>
      </div>
      <Hint className="mb-2">{t("hl.intro")}</Hint>
      {list.map((f, i) => (
        <div key={f.id} className={`mb-3 ${cardCls}`}>
          <div className="flex items-end gap-2 mb-1">
            <div className="flex-1">
              <FormField label={t("hl.field")} hint={cat && cat.a ? `${t("widgets.allowedFields")} ${cat.a.join(", ")}` : undefined}>
                <Input value={f.field} onChange={(e) => patchField(i, { field: e.target.value })} placeholder="queued" />
              </FormField>
            </div>
            <IconBtn danger title={t("tip.deleteItem")} onClick={() => onChange({ highlight: list.filter((_, j) => j !== i) })}><Trash2 size={15} /></IconBtn>
          </div>
          <Toggle checked={f.valueOnly} onChange={(v) => patchField(i, { valueOnly: v })} label="valueOnly" hint={t("toggle.valueOnly")} />
          {(f.rules || []).map((r, ri) => (
            <div key={r.id} className="mb-2 rounded-lg bg-sunken/50 p-2">
              <div className="flex gap-1.5 items-center mb-1">
                <Select aria-label="kind" value={r.kind} onChange={(e) => {
                  const kind = e.target.value;
                  patchRule(i, ri, { kind, when: kind === "numeric" ? "gte" : "equals" });
                }}>
                  <option value="numeric">numeric</option><option value="string">string</option>
                </Select>
                <Select aria-label="level" value={r.level} onChange={(e) => patchRule(i, ri, { level: e.target.value })}>
                  {HL_LEVELS.map((l) => <option key={l}>{l}</option>)}
                </Select>
                <Select aria-label="when" value={r.when} onChange={(e) => patchRule(i, ri, { when: e.target.value })}>
                  {(r.kind === "numeric" ? HL_NUM_OPS : HL_STR_OPS).map((o) => <option key={o}>{o}</option>)}
                </Select>
                <IconBtn danger title={t("tip.deleteRow")} onClick={() => patchField(i, { rules: f.rules.filter((_, j) => j !== ri) })}><Trash2 size={15} /></IconBtn>
              </div>
              {r.kind === "numeric" && (r.when === "between" || r.when === "outside") ? (
                <div className="grid grid-cols-2 gap-1.5">
                  <Input aria-label="min" value={r.min} placeholder="min" onChange={(e) => patchRule(i, ri, { min: e.target.value })} />
                  <Input aria-label="max" value={r.max} placeholder="max" onChange={(e) => patchRule(i, ri, { max: e.target.value })} />
                </div>
              ) : (
                <Input aria-label="value" value={r.value} placeholder={r.kind === "numeric" ? "20" : "All good"} onChange={(e) => patchRule(i, ri, { value: e.target.value })} />
              )}
              <div className="flex flex-wrap items-center gap-3 mt-1">
                <Toggle checked={r.negate} onChange={(v) => patchRule(i, ri, { negate: v })} label="negate" hint={t("toggle.negate")} />
                {r.kind === "string" && <Toggle checked={r.caseSensitive} onChange={(v) => patchRule(i, ri, { caseSensitive: v })} label="caseSensitive" hint={t("toggle.caseSensitive")} />}
                {r.kind === "string" && r.when === "regex" && (
                  <input value={r.flags} placeholder="flags" aria-label="flags" onChange={(e) => patchRule(i, ri, { flags: e.target.value })}
                    className={`${inputBase} w-24 font-mono`} />
                )}
              </div>
            </div>
          ))}
          <button onClick={() => patchField(i, { rules: [...(f.rules || []), newHlRule()] })}
            className={addBtn}>+ {t("hl.addRule")}</button>
        </div>
      ))}
    </div>
  );
}


function CustomApiEditor({ widget: w, onChange }: { widget: Widget; onChange: (patch: Partial<Widget>) => void }) {
  const t = useT();
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const display = (w.fields.find(([k]) => k === "display") || [])[1] || "block";
  const setDisplay = (v: string) => {
    const others = w.fields.filter(([k]) => k !== "display");
    const fields = v === "block" ? others : [...others, ["display", v] as Pair];
    onChange({ fields, mappingsMode: v === "dynamic-list" ? "dynamic" : "list", dynamic: w.dynamic || { items: "", name: "", label: "", limit: "", format: "", target: "" } });
  };
  const maps = w.mappings || [];
  const patchMap = (i: number, patch: Partial<Mapping>) => onChange({ mappings: maps.map((m, j) => (j === i ? { ...m, ...patch } : m)) });
  const moveMap = (i: number, d: number) => { const j = i + d; if (j < 0 || j >= maps.length) return; const a = [...maps]; [a[i], a[j]] = [a[j], a[i]]; onChange({ mappings: a }); };
  const dyn: DynamicMap = w.dynamic || {};
  const setDyn = (patch: DynamicMap) => onChange({ dynamic: { ...dyn, ...patch } });

  return (
    <div className="mt-3 rounded-lg border border-accent/40 bg-accent/5 p-3">
      <div className="mb-2"><HeadText className="!text-accent">{t("ca.section")}</HeadText></div>

      <FormField label="display" hint={t("ca.displayHint")}>
        <Select value={display} onChange={(e) => setDisplay(e.target.value)}>
          {CA_DISPLAY.map((d) => <option key={d}>{d}</option>)}
        </Select>
      </FormField>

      {display === "dynamic-list" ? (
        <>
          <SubHead className="mb-1">{t("ca.dynamic")}</SubHead>
          <div className="grid grid-cols-2 gap-2">
            <FormField label="items" hint={t("ca.itemsHint")}><Input value={dyn.items || ""} onChange={(e) => setDyn({ items: e.target.value })} /></FormField>
            <FormField label="limit" hint={t("ca.limitHint")}><Input value={(w.dynamic || {}).limit || ""} onChange={(e) => setDyn({ limit: e.target.value })} /></FormField>
            <FormField label="name" hint={t("ca.nameHint")}><Input value={(w.dynamic || {}).name || ""} onChange={(e) => setDyn({ name: e.target.value })} /></FormField>
            <FormField label="label" hint={t("ca.labelRightHint")}><Input value={(w.dynamic || {}).label || ""} onChange={(e) => setDyn({ label: e.target.value })} /></FormField>
            <FormField label="format" hint={t("ca.dynFormatHint")}>
              <ListField label="format" value={(w.dynamic || {}).format || ""} onChange={(v) => setDyn({ format: v })} values={CA_FORMATS} def="text" empty />
            </FormField>
            <FormField label="target" hint={t("ca.targetHint")}><Input value={(w.dynamic || {}).target || ""} onChange={(e) => setDyn({ target: e.target.value })} /></FormField>
          </div>
        </>
      ) : (
        <>
          <div className="mb-1 flex items-center justify-between">
            <HeadText>mappings</HeadText>
            <button onClick={() => onChange({ mappings: [...maps, newMapping()] })} className={addBtn}><Plus size={14} /> {t("ca.addMapping")}</button>
          </div>
          {!maps.length && <Hint className="mb-2">{t("ca.noMappings")}</Hint>}
          {maps.map((m, i) => (
            <div key={m.id} className={`mb-3 ${cardCls}`}>
              <div className="flex items-center gap-1 mb-1">
                <span className="flex-1 text-[0.8125rem] text-muted">{m.label || m.field || t("ca.mapping", { n: i + 1 })}</span>
                <IconBtn title={t("tip.duplicate")} onClick={() => onChange({ mappings: insertAfter(maps, i, cloneMapping(m)) })}><Copy size={15} /></IconBtn>
                <IconBtn title={t("tip.up")} onClick={() => moveMap(i, -1)}><ChevronUp size={12} /></IconBtn>
                <IconBtn title={t("tip.down")} onClick={() => moveMap(i, 1)}><ChevronDown size={12} /></IconBtn>
                <IconBtn danger title={t("tip.deleteItem")} onClick={() => onChange({ mappings: maps.filter((_, j) => j !== i) })}><Trash2 size={15} /></IconBtn>
              </div>
              {m.raw ? (
                <>
                  <p className="text-[0.8125rem] text-warn mb-1">{t("ca.rawEntry")}</p>
                  <textarea aria-label="mapping" value={m.raw} onChange={(e) => patchMap(i, { raw: e.target.value })} rows={4}
                    className={textareaCls} />
                </>
              ) : (
                <>
                  <FormField label="field" hint={t("ca.fieldHint")}><Input value={m.field} onChange={(e) => patchMap(i, { field: e.target.value })} placeholder="origin.name" /></FormField>
                  <div className="grid grid-cols-2 gap-2">
                    <FormField label="label" hint={t("ca.mapLabelHint")}><Input value={m.label} onChange={(e) => patchMap(i, { label: e.target.value })} /></FormField>
                    <FormField label="format" hint={t("ca.mapFormatHint")}>
                      <ListField label="format" value={m.format} onChange={(v) => patchMap(i, { format: v })} values={CA_FORMATS} def="text" empty />
                    </FormField>
                  </div>
                  {m.format === "date" && (
                    <div className="grid grid-cols-3 gap-2">
                      <FormField label="locale" hint={t("ca.localeHint")}><Input value={m.locale} onChange={(e) => patchMap(i, { locale: e.target.value })} placeholder="de" /></FormField>
                      <FormField label="dateStyle" hint={t("ca.dateStyleHint")}><ListField label="dateStyle" value={m.dateStyle} onChange={(v) => patchMap(i, { dateStyle: v })} values={CA_DATESTYLES} def="long" empty /></FormField>
                      <FormField label="timeStyle" hint={t("ca.timeStyleHint")}><ListField label="timeStyle" value={m.timeStyle} onChange={(v) => patchMap(i, { timeStyle: v })} values={CA_DATESTYLES} empty /></FormField>
                    </div>
                  )}
                  {m.format === "relativeDate" && (
                    <div className="grid grid-cols-3 gap-2">
                      <FormField label="locale" hint={t("ca.localeHint")}><Input value={m.locale} onChange={(e) => patchMap(i, { locale: e.target.value })} placeholder="de" /></FormField>
                      <FormField label="style" hint={t("ca.relStyleHint")}><ListField label="style" value={m.style} onChange={(v) => patchMap(i, { style: v })} values={CA_RELSTYLES} def="long" empty /></FormField>
                      <FormField label="numeric" hint={t("ca.numericHint")}><ListField label="numeric" value={m.numeric} onChange={(v) => patchMap(i, { numeric: v })} values={CA_NUMERIC} def="always" empty /></FormField>
                    </div>
                  )}
                  <button onClick={() => setOpen((o) => ({ ...o, [m.id]: !o[m.id] }))} className={addBtn}>
                    {open[m.id] ? t("ca.less") : t("ca.more")}
                  </button>
                  {open[m.id] && (
                    <div className="mt-3 border-t border-line-soft pt-3">
                      <MicroHead className="mb-1">{t("ca.transform")}</MicroHead>
                      <div className="grid grid-cols-3 gap-2">
                        <FormField label="prefix" hint={t("ca.prefixHint")}><Input value={m.prefix} onChange={(e) => patchMap(i, { prefix: e.target.value })} placeholder="$" /></FormField>
                        <FormField label="suffix" hint={t("ca.suffixHint")}><Input value={m.suffix} onChange={(e) => patchMap(i, { suffix: e.target.value })} placeholder="kW" /></FormField>
                        <FormField label="scale" hint={t("ca.scaleHint")}><Input value={m.scale} onChange={(e) => patchMap(i, { scale: e.target.value })} placeholder="0.001" /></FormField>
                      </div>
                      <MicroHead className="mb-1">remap</MicroHead>
                      {(m.remap || []).map((r, ri) => (
                        <div key={ri} className="flex gap-1.5 items-center mb-1">
                          <button onClick={() => patchMap(i, { remap: m.remap.map((x, j) => (j === ri ? { ...x, any: !x.any } : x)) })}
                            className={`h-9 rounded-lg border px-2.5 font-mono text-sm ${r.any ? "border-accent text-accent" : "border-line text-muted"}`}>any</button>
                          <input value={r.any ? "" : r.value} disabled={r.any} placeholder={t("ca.remapValue")} aria-label={t("ca.remapValue")}
                            onChange={(e) => patchMap(i, { remap: m.remap.map((x, j) => (j === ri ? { ...x, value: e.target.value } : x)) })}
                            className={`${inputBase} w-[30%] min-w-0 font-mono`} />
                          <input value={r.to} placeholder={t("ca.remapTo")} aria-label={t("ca.remapTo")}
                            onChange={(e) => patchMap(i, { remap: m.remap.map((x, j) => (j === ri ? { ...x, to: e.target.value } : x)) })}
                            className={`${inputBase} min-w-0 flex-1 font-mono`} />
                          <IconBtn danger title={t("tip.deleteRow")} onClick={() => patchMap(i, { remap: m.remap.filter((_, j) => j !== ri) })}><Trash2 size={15} /></IconBtn>
                        </div>
                      ))}
                      <button onClick={() => patchMap(i, { remap: [...(m.remap || []), { value: "", any: false, to: "" }] })} className={addBtn}>+ remap</button>

                      <MicroHead className="mt-3 mb-1">additionalField</MicroHead>
                      <Hint className="mb-1">{t("ca.additionalHint")}</Hint>
                      {m.additionalField ? (
                        <>
                          <div className="grid grid-cols-3 gap-2">
                            <FormField label="field" hint={t("ca.addFieldHint")}><Input value={m.additionalField.field || ""} onChange={(e) => patchMap(i, { additionalField: { ...(m.additionalField as AdditionalField), field: e.target.value } })} /></FormField>
                            <FormField label="color" hint={t("ca.addColorHint")}><ListField label="color" value={m.additionalField.color || ""} onChange={(v) => patchMap(i, { additionalField: { ...(m.additionalField as AdditionalField), color: v } })} values={CA_COLORS} empty /></FormField>
                            <FormField label="format" hint={t("ca.addFormatHint")}><ListField label="format" value={m.additionalField.format || ""} onChange={(v) => patchMap(i, { additionalField: { ...(m.additionalField as AdditionalField), format: v } })} values={CA_FORMATS} def="text" empty /></FormField>
                          </div>
                          <button onClick={() => patchMap(i, { additionalField: null })} className="text-[0.8125rem] text-danger hover:underline">{t("ca.removeAdditional")}</button>
                        </>
                      ) : (
                        <button onClick={() => patchMap(i, { additionalField: { field: "", color: "", format: "" } })} className={addBtn}>+ additionalField</button>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>
          ))}
        </>
      )}

    </div>
  );
}


export function ServiceForm({ service: s, onChange }: { service: Service; onChange: (patch: Partial<Service>) => void }) {
  const t = useT();
  const iconHint = useIconHint();
  const { cfg } = useEditor();
  const servers = (cfg.dockerServers || []).map((d) => d.name).filter(Boolean);
  const nodes = cfg.proxmoxNodes.map((n) => n.name).filter(Boolean);
  const widgets = s.widgets || [];
  const ask = useConfirm();
  /* by widget id: the template applied last, and whether a type change left fields that may not fit ("warn" shows the notice, "kept" only the marks) */
  const [lastPreset, setLastPreset] = useState<Record<string, string>>({});
  const [typeNote, setTypeNote] = useState<Record<string, "warn" | "kept" | undefined>>({});
  const [openBlocks, setOpenBlocks] = useState<Record<number, boolean>>({});
  const [tab, setTab] = useState("general");
  const catalog = useCatalog(); // the lists below change when the catalog is updated from the docs
  const typeOptions = useMemo(() => {
    const known = new Set(WIDGET_TYPES);
    widgets.forEach((w) => { if (w.type) known.add(w.type); });
    return [...known].sort().map((x) => ({ value: x, label: x, detail: CATALOG_BY_TYPE[x] && CATALOG_BY_TYPE[x].n.toLowerCase() !== x ? CATALOG_BY_TYPE[x].n : undefined }));
  }, [widgets, catalog]);
  const presetOptions = useMemo(() => [
    ...WIDGET_CATALOG.map((c) => ({ value: c.s, label: c.n, detail: c.t })),
    ...GENERIC_PRESETS.map((g) => ({ value: "g:" + g.id, label: g.label, detail: t("widgets.presetGeneric") })),
  ], [catalog, t]);
  const patchWidget = (i: number, patch: Partial<Widget>) => onChange({ widgets: widgets.map((w, j) => (j === i ? { ...w, ...patch } : w)) });
  /** A template replaces the whole widget (a generic one only its fields): asks first when values the user entered would be lost. */
  const applyPreset = async (i: number, v: string) => {
    const w = widgets[i];
    const g = GENERIC_PRESETS.find((x) => "g:" + x.id === v);
    const c = WIDGET_CATALOG.find((x) => x.s === v);
    if (!g && !c) return;
    const fromCatalog = (e: CatalogEntry): Widget => ({ ...newWidget(), id: w.id, type: e.t, fields: copyPairs(e.f), block: e.b || "" });
    const next = c ? fromCatalog(c) : { ...w, fields: copyPairs(g!.fields) };
    const old = CATALOG_BY_TYPE[w.type];
    /* untouched example values alone need no question; once asked, everything that goes is named */
    const examples = [...(old ? widgetPairs(fromCatalog(old)) : []), ...GENERIC_PRESETS.flatMap((x) => x.fields)];
    const before = widgetPairs(w), after = widgetPairs(next);
    if (lostKeys(before, after, examples).length && !(await ask({
      title: t("widgets.overwriteTitle"), message: t("widgets.overwriteText", { name: c ? c.n : g!.label, fields: lostKeys(before, after).join(", ") }),
      confirmLabel: t("widgets.overwrite"), cancelLabel: t("confirm.cancel"),
    }))) return;
    setLastPreset((p) => ({ ...p, [w.id]: v }));
    patchWidget(i, next);
    if (c) setTypeNote((n) => ({ ...n, [w.id]: undefined }));
  };
  return (
    <div>
            <Tabs value={tab} onValueChange={setTab} items={[
        { value: "general", label: t("tab.general") },
        { value: "widgets", label: t("tab.widgets"), marked: widgets.length > 0 },
        { value: "availability", label: t("tab.availability"), marked: !!(s.ping || s.siteMonitor || s.statusStyle) },
        { value: "docker", label: t("tab.docker"), marked: !!(s.server || s.container || s.showStats != null) },
        { value: "proxmox", label: t("tab.proxmox"), marked: !!(s.proxmoxNode || s.proxmoxVMID || s.proxmoxType) },
        { value: "kubernetes", label: t("tab.kubernetes"), marked: !!(s.namespace || s.app || s.podSelector != null) },
      ]}>
        <TabPanel value="general">
          <Block doc="https://gethomepage.dev/configs/services/" hint={t("sec.basicHint")}>
      <div className="cq-grid"><FormField label={t("field.nameLabel")} hint={t("hint.itemName")}><Input value={s.name} onChange={(e) => onChange({ name: e.target.value })} /></FormField><FormField label="description" hint={t("hint.descriptionService")}><Input value={s.description} onChange={(e) => onChange({ description: e.target.value })} /></FormField></div>
      <FormField label="icon" hint={iconHint("field.iconHint")}>
        <IconField name={s.name} value={s.icon} onChange={(v) => onChange({ icon: v })} iconStyle={"gradient"} />
      </FormField>
      <div className="flex gap-2 items-start">
        <div className="flex-1 min-w-0">
          <FormField label="href" hint={t("hint.href")}><Input value={s.href} placeholder="https://service.host" onChange={(e) => onChange({ href: e.target.value })} /></FormField>
        </div>
        <div className="w-24 shrink-0">
          <FormField label="target" hint={t("hint.target")}>
            <Select value={s.target} onChange={(e) => onChange({ target: e.target.value })}>
              <option value="">{t("opt.global")}</option>{["_blank", "_self", "_top"].map((x) => <option key={x}>{x}</option>)}
            </Select>
          </FormField>
        </div>
      </div>
      </Block>
          <div className="mt-4"><Block doc="https://gethomepage.dev/configs/custom-css-js/" hint={t("sec.cssHint")}>
        <FormField label="id" hint={t("field.idHint")}><Input value={s.elementId} onChange={(e) => onChange({ elementId: e.target.value })} /></FormField>
      </Block></div>
        </TabPanel>
        <TabPanel value="availability"><Block doc="https://gethomepage.dev/configs/services/#ping" hint={t("sec.availabilityHint")}>
        <div className="cq-grid"><FormField label="ping" hint={t("field.pingHint")}><Input value={s.ping} onChange={(e) => onChange({ ping: e.target.value })} /></FormField><FormField label="siteMonitor" hint={t("field.siteMonitorHint")}><Input value={s.siteMonitor} onChange={(e) => onChange({ siteMonitor: e.target.value })} /></FormField></div>
        <FormField label="statusStyle" hint={t("hint.statusStyle")}>
          <Select value={s.statusStyle} onChange={(e) => onChange({ statusStyle: e.target.value })}>
            <option value="">{t("opt.global")}</option><option value="dot">dot</option><option value="basic">basic</option>
          </Select>
        </FormField>
      </Block></TabPanel>
        <TabPanel value="docker"><Block doc="https://gethomepage.dev/configs/docker/" hint={t("sec.dockerHint")}>
        <div className="flex gap-2">
          <div className="flex-1 min-w-0">
            <FormField label="server" hint={t("hint.server")}>
              {servers.length ? (
                <Select value={servers.includes(s.server) || !s.server ? s.server : "__free"} onChange={(e) => onChange({ server: e.target.value === "__free" ? s.server : e.target.value })}>
                  <option value="">{t("opt.empty")}</option>
                  {servers.map((n) => <option key={n} value={n}>{n}</option>)}
                  {s.server && !servers.includes(s.server) && <option value="__free">{s.server}</option>}
                </Select>
              ) : (
                <Input value={s.server} onChange={(e) => onChange({ server: e.target.value })} />
              )}
            </FormField>
          </div>
          <div className="flex-1 min-w-0"><FormField label="container" hint={t("hint.container")}><Input value={s.container} onChange={(e) => onChange({ container: e.target.value })} /></FormField></div>
        </div>
        <FormField label="showStats" hint={t("hint.showStats")}>
          <Select value={s.showStats === null ? "" : String(s.showStats)} onChange={(e) => onChange({ showStats: e.target.value === "" ? null : e.target.value === "true" })}>
            <option value="">{t("opt.global")}</option><option value="true">true</option><option value="false">false</option>
          </Select>
        </FormField>
        {s.server && servers.length > 0 && !servers.includes(s.server) && (
          <Hint className="mt-1 !text-warn">{t("docker.unknownServer", { name: s.server })}</Hint>
        )}
        {s.container && !s.server && <Hint className="mt-1 !text-warn">{t("docker.noServer")}</Hint>}
      </Block></TabPanel>
        <TabPanel value="proxmox"><Block doc="https://gethomepage.dev/configs/proxmox/" hint={t("sec.proxmoxHint")}>
        <div className="flex gap-2">
          <div className="flex-1 min-w-0"><FormField label="proxmoxNode" hint={t("hint.proxmoxNode")}><Input value={s.proxmoxNode} list="proxmox-nodes" onChange={(e) => onChange({ proxmoxNode: e.target.value })} /></FormField><datalist id="proxmox-nodes">{nodes.map((n) => <option key={n} value={n} />)}</datalist></div>
          <div className="w-24 shrink-0"><FormField label="VMID" hint={t("hint.proxmoxVMID")}><Input value={s.proxmoxVMID} onChange={(e) => onChange({ proxmoxVMID: e.target.value })} /></FormField></div>
          <div className="w-24 shrink-0">
            <FormField label="type" hint={t("hint.proxmoxType")}>
              <Select value={s.proxmoxType || "qemu"} onChange={(e) => onChange({ proxmoxType: e.target.value === "qemu" ? "" : e.target.value })}>
                <option>qemu</option><option>lxc</option>
              </Select>
            </FormField>
          </div>
        </div>
        {s.proxmoxNode && nodes.length > 0 && !nodes.includes(s.proxmoxNode) && <Hint className="mt-1 !text-warn">{t("proxmox.unknownNode", { name: s.proxmoxNode })}</Hint>}
      </Block></TabPanel>
        <TabPanel value="kubernetes"><Block doc="https://gethomepage.dev/configs/kubernetes/#services" hint={t("sec.kubernetesHint")}>
        <div className="cq-grid">
          <FormField label="namespace" hint={t("hint.namespace")}><Input value={s.namespace ?? ""} onChange={(e) => onChange({ namespace: e.target.value })} /></FormField>
          <FormField label="app" hint={t("hint.app")}><Input value={s.app ?? ""} onChange={(e) => onChange({ app: e.target.value })} /></FormField>
        </div>
        <Toggle checked={s.podSelector != null} onChange={(v) => onChange({ podSelector: v ? "" : null })} label={t("k8s.ownSelector")} hint={t("k8s.ownSelectorHint")} />
        {s.podSelector != null && <FormField label="podSelector" hint={t("hint.podSelector")}><Input value={s.podSelector} placeholder="app.kubernetes.io/name=emby" onChange={(e) => onChange({ podSelector: e.target.value })} /></FormField>}
      </Block></TabPanel>
        <TabPanel value="widgets">
          <div>
        <div className="mb-2 flex items-center justify-between">
          <HeadText>{t("widgets.title")}</HeadText>
          <button onClick={() => onChange({ widgets: [...widgets, { ...newWidget(), fields: [["url", ""]] }] })}
            className={addBtn}><Plus size={14} /> {t("widgets.add")}</button>
        </div>
        {!widgets.length && <Hint>{t("widgets.none")}</Hint>}
        {widgets.map((w, i) => {
          const cat = CATALOG_BY_TYPE[w.type];
          const preset = presetOptions.find((o) => o.value === lastPreset[w.id]);
          const note = typeNote[w.id];
          const mismatch = note ? fieldMismatch(w.type, w.fields.map(([k]) => k), blockKeys(w)) : { extra: [], missing: [] };
          const setNote = (v: "warn" | "kept" | undefined) => setTypeNote((n) => ({ ...n, [w.id]: v }));
          const docSlug = DOC_SLUG_BY_TYPE[w.type] || w.type;
          return (
          <div key={w.id} className={`mb-3 ${cardCls}`}>
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm font-medium text-muted">{t("widgets.number", { n: i + 1 })}</span>
              <IconBtn title={t("tip.duplicate")} onClick={() => onChange({ widgets: insertAfter(widgets, i, cloneWidget(w)) })}><Copy size={15} /></IconBtn>
              <IconBtn danger title={t("widgets.remove")} onClick={() => onChange({ widgets: widgets.filter((_, j) => j !== i) })}><Trash2 size={15} /></IconBtn>
            </div>
            <FormField label={t("widgets.preset")} hint={t("widgets.presetHint", { n: WIDGET_CATALOG.length })}>
              {/* the name stays in the field only while the type still is the template's */}
              <Combobox label={t("widgets.presetSearch")} placeholder={t("widgets.presetSearch")} options={presetOptions}
                value={preset && (preset.value.startsWith("g:") || preset.detail === w.type) ? preset.label : ""}
                onPick={(v) => { if (v) void applyPreset(i, v); else setLastPreset((p) => ({ ...p, [w.id]: "" })); }} />
            </FormField>
            <FormField label="type" hint={t("widgets.typeHint")}>
              <Combobox mono label={t("widgets.typeSearch")} placeholder={t("widgets.typeSearch")} options={typeOptions} value={w.type}
                custom={(text) => t("widgets.typeUse", { value: text })}
                onPick={(v) => {
                  if (v === w.type) return;
                  patchWidget(i, { type: v });
                  /* nothing is removed on a type change: only point out what may not fit. A fresh widget (no type yet) is not nagged about what it still lacks. */
                  const m = fieldMismatch(v, w.fields.map(([k]) => k), blockKeys(w));
                  setNote(m.extra.length || (w.type && m.missing.length) ? "warn" : undefined);
                }} />
            </FormField>
            {note === "warn" && (mismatch.extra.length > 0 || mismatch.missing.length > 0) && (
              <div role="status" className="mb-3 rounded-lg border border-warn/60 bg-warn/10 px-3 py-2 text-sm text-fg">
                <p className="flex items-center gap-1.5 font-medium text-warn"><AlertTriangle size={15} aria-hidden="true" />{t("widgets.mismatchTitle", { name: cat ? cat.n : w.type })}</p>
                <p className="mt-1 text-[0.8125rem] leading-snug">
                  {mismatch.extra.length > 0 && <>{t("widgets.mismatchExtra")} <span className="font-mono">{mismatch.extra.join(", ")}</span>. </>}
                  {mismatch.missing.length > 0 && <>{t("widgets.mismatchMissing")} <span className="font-mono">{mismatch.missing.join(", ")}</span>. </>}
                  {t("widgets.mismatchKept")}
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button type="button" className={`${addBtn} h-auto min-h-8 py-1 text-left`} onClick={() => {
                    const keep = w.fields.filter(([k]) => !mismatch.extra.includes(k.trim()));
                    patchWidget(i, { fields: [...keep, ...mismatch.missing.map((k) => newOption(w.type, k))] });
                    setNote(undefined);
                  }}>{t("widgets.mismatchFix", { remove: mismatch.extra.length, add: mismatch.missing.length })}</button>
                  <button type="button" className="h-8 px-2 text-sm text-muted hover:text-fg hover:underline" onClick={() => setNote("kept")}>{t("widgets.mismatchKeep")}</button>
                </div>
              </div>
            )}
            {w.type && <a href={`https://gethomepage.dev/widgets/services/${docSlug}/`} target="_blank" rel="noreferrer"
              className="inline-flex items-center gap-1 text-[0.8125rem] text-accent hover:underline mb-3"><Link2 size={11} /> {t("widgets.docLink", { type: cat ? cat.n : w.type })}</a>}
            <DocCompare key={w.type} type={w.type} />
            <KeyValueRows of={w.type} taken={["type"]} spec={(k) => optionInfo(w.type, k)} rows={w.fields} onChange={(rows) => patchWidget(i, { fields: rows })}
              flag={(k) => (mismatch.extra.includes(k.trim()) ? t("widgets.notListed", { type: w.type }) : undefined)} />
            <div className="flex flex-wrap gap-1.5 mt-2">
              {(() => {
                /* Suggestions: first the fields the docs list for this type and
                   that are still missing, then the extras that are possible everywhere. */
                const have = [...w.fields.map(([k]) => k), ...blockKeys(w)];
                const fromDocs = cat ? [...cat.f.map(([k]) => k), ...Object.keys(cat.o ?? {})] : ["url", "key", "username", "password"];
                const fresh = freshOptions(w.type);
                const extra = cat && cat.a ? ["fields", "refreshInterval", "hideErrors"] : ["refreshInterval", "hideErrors"];
                return [...fromDocs, ...extra]
                  .filter((k, n, all) => !have.includes(k) && all.indexOf(k) === n)
                  .map((k) => (
                    <button key={k} onClick={() => patchWidget(i, { fields: [...w.fields, newOption(w.type, k)] })} title={fresh.includes(k) ? t("catalog.fresh") : undefined}
                      className={chipClass(fresh.includes(k))}>+ {k}</button>
                  ));
              })()}
              <button onClick={() => patchWidget(i, { fields: [...w.fields, ["", ""]] })} className={`${chipBtn} !font-sans`}>+ {t("widgets.addOwn")}</button>
            </div>
            {cat && cat.a && !w.fields.some(([k]) => k === "fields") && (
              <p className="mt-2 text-[0.8125rem] text-muted">
                {t("widgets.allowedFields")} <span className="font-mono text-fg-2">{cat.a.join(", ")}</span>{" "}
                <button onClick={() => patchWidget(i, { fields: [...w.fields.filter(([k]) => k !== "fields"), ["fields", (cat.a ?? []).join(", ")] as Pair] })}
                  className={addBtn}>{t("widgets.allowedApply")}</button>
              </p>
            )}
            <Hint className="mt-2">{t("widgets.fieldsHint")}</Hint>
            {(HEADER_TYPES.includes(w.type) || (w.headers || []).length > 0) && (
              <div className="mt-3">
                <SubHead className="mb-1">{t("widgets.headers")}</SubHead>
                <KeyValueRows of={w.type} rows={w.headers || []} onChange={(rows) => patchWidget(i, { headers: rows })} keyPlaceholder="X-API-Token" />
                <button onClick={() => patchWidget(i, { headers: [...(w.headers || []), ["", ""]] })} className={`${addBtn} mt-1`}>+ {t("widgets.addHeader")}</button>
              </div>
            )}
            {/* a body on one line is a row above, twice it would be a duplicate key */}
            {!w.fields.some(([k]) => k === "requestBody") && (BODY_TYPES.includes(w.type) || String(w.requestBody || "").trim()) && (
              <div className="mt-3">
                <SubHead className="mb-1">{t("widgets.requestBody")}</SubHead>
                <textarea value={w.requestBody || ""} onChange={(e) => patchWidget(i, { requestBody: e.target.value })} rows={3}
                  placeholder={"foo: bar"}
                  className={textareaCls} />
                <Hint className="mt-1">{t("ca.requestBodyHint")}</Hint>
              </div>
            )}
            {w.type === "customapi"
              ? <CustomApiEditor widget={w} onChange={(patch) => patchWidget(i, patch)} />
              : <HighlightEditor widget={w} cat={cat} onChange={(patch) => patchWidget(i, patch)} />}
            {String(w.block || "").trim() || openBlocks[i] ? (
              <div className="mt-3">
                <SubHead className="mb-1">{t("widgets.advanced")}</SubHead>
                <textarea value={w.block || ""} onChange={(e) => patchWidget(i, { block: e.target.value })} rows={6}
                  placeholder={"mappings:\n  - field: status\n    label: Status\n    format: text"}
                  className={textareaCls} />
                <Hint className="mt-1">{t("widgets.advancedHint")}</Hint>
              </div>
            ) : (
              <button onClick={() => setOpenBlocks((o) => ({ ...o, [i]: true }))}
                className={`${addBtn} mt-3 w-fit`}>+ {t("widgets.advanced")}</button>
            )}
          </div>
          );
        })}
      </div>
        </TabPanel>
      </Tabs>
    </div>
  );
}


export function BookmarkForm({ bookmark: b, onChange }: { bookmark: Bookmark; onChange: (patch: Partial<Bookmark>) => void }) {
  const t = useT();
  const iconHint = useIconHint();
  return (
    <div>
      <div className="mb-3 flex justify-end"><DocLink href="https://gethomepage.dev/configs/bookmarks/" /></div>
            <FormField label={t("field.nameLabel")} hint={t("hint.itemName")}><Input value={b.name} onChange={(e) => onChange({ name: e.target.value })} /></FormField>
      <FormField label="description" hint={t("field.bookmarkDescHint")}><Input value={b.description} onChange={(e) => onChange({ description: e.target.value })} /></FormField>
      <FormField label="abbr" hint={t("field.abbrHint")}><Input value={b.abbr} maxLength={6} onChange={(e) => onChange({ abbr: e.target.value })} /></FormField>
      <FormField label="icon" hint={iconHint("field.bookmarkIconHint")}>
        <IconField name={b.name} value={b.icon} onChange={(v) => onChange({ icon: v })} iconStyle={"gradient"} />
      </FormField>
      <FormField label="href" hint={breaksGroup(b) ? <span className="text-warn">{t("hint.badAddress")}</span> : t("hint.href")}><Input value={b.href} placeholder="https://example.com/" onChange={(e) => onChange({ href: e.target.value })} /></FormField>
      <FormField label="id" hint={t("field.idHint")}><Input value={b.elementId} onChange={(e) => onChange({ elementId: e.target.value })} /></FormField>
    </div>
  );
}


/* Edit an info widget. List, order and deletion live in the list column (shell.tsx). */
export function InfoWidgetEditor({ w, patch }: { w: InfoWidget; patch: (p: Partial<InfoWidget>) => void }) {
  const t = useT();
  const { cfg } = useEditor();
  useCatalog(); // the options below change when the catalog is updated from the docs
  const language = cfg.settings.language;
  const meta = INFO_WIDGETS.find((x) => x.type === w.type);
  const hasIcon = w.type === "logo" || w.type === "customapi";
  const iconAt = hasIcon ? w.fields.findIndex(([k]) => k === "icon") : -1; // has a field of its own, not a row
  const have = w.fields.map(([k]) => k);
  const more = meta ? infoOptions(meta).filter((k) => !have.includes(k) && !(hasIcon && k === "icon")) : [];
  const fresh = freshOptions(w.type, true);
  const iconHint = useIconHint();
  const isClock = w.type === "datetime";
  const clock = isClock ? clockSample(w.fields, language) : undefined;
  const misplaced = (k: string) => { const name = clockMisplaced(k); return name === undefined ? undefined : name ? t("info.clockMisplaced", { name }) : t("info.clockUnknown"); };
  /* an option that came with a catalog update has no text yet */
  const explain = (k: string) => { const key = `info.opt.${k}`, text = t(key); return text === key ? undefined : text; };
  return (
    <div>
      <div className="mb-2 font-mono text-sm text-fg">{w.type}</div>
      <a href={`https://gethomepage.dev/widgets/info/${meta ? meta.doc : w.type}/`} target="_blank" rel="noreferrer"
        className="inline-flex items-center gap-1 text-[0.8125rem] text-accent hover:underline mb-2"><Link2 size={11} /> {t("info.doc")}</a>
      <DocCompare key={w.type} type={w.type} info />
      {meta && !meta.verified && <p className="text-[0.8125rem] text-warn mb-2">{t("info.notVerified")}</p>}
      {hasIcon && (
        <FormField label="icon" hint={iconHint("field.iconHint")}>
          <IconField name="" value={w.fields[iconAt]?.[1] ?? ""} onChange={(v) => patch({ fields: withOption(w.fields, "icon", v) })} iconStyle={cfg.settings.iconStyle} />
        </FormField>
      )}
      <KeyValueRows of={w.type} spec={(k) => optionInfo(w.type, k, true)} hint={isClock || w.type === "greeting" ? explain : undefined} flag={isClock ? misplaced : undefined}
        sample={isClock ? (k, v) => (k.startsWith("format.") ? clockValueSample(w.fields, k, v, language) : undefined) : undefined} rows={w.fields.filter((_, i) => i !== iconAt)} taken={iconAt < 0 ? [] : ["icon"]} onChange={(rows) => patch({ fields: iconAt < 0 ? rows : [...rows.slice(0, iconAt), w.fields[iconAt], ...rows.slice(iconAt)] })} />
      {clock !== undefined && <p className={`mt-2 text-sm ${clock === null ? "text-warn" : "text-fg-2"}`} role="status">{clock === null ? t("info.clockBad") : t("info.clock", { text: clock })}</p>}
      {more.length > 0 && <div className="mt-2 flex flex-wrap gap-1.5">{more.map((k) => <button key={k} onClick={() => patch({ fields: [...w.fields, newOption(w.type, k, true)] })} title={fresh.includes(k) ? t("catalog.fresh") : undefined} className={chipClass(fresh.includes(k))}>+ {k}</button>)}</div>}
      <div className="mt-2 flex flex-wrap gap-2">
        <button onClick={() => patch({ fields: [...w.fields, ["", ""]] })} className={addBtn}>+ {t("info.addOption")}</button>
        {meta && meta.fields.length > 0 && (
          <button onClick={() => patch({ fields: copyPairs(meta.fields) })} className={addBtn}>{t("info.loadExample")}</button>
        )}
      </div>
      <Hint className="mt-3">{t("info.hint")}</Hint>
    </div>
  );
}

/* Edit a group: name, icon and layout (used to be expanded in the sidebar). */
export function GroupForm({ group: g, cfg, onChange, onRenamed, onNest }: { group: Group; cfg: Config; onChange: (patch: Partial<Group>) => void; onRenamed: () => void; onNest: (parent?: string) => void }) {
  const t = useT();
  const iconHint = useIconHint();
  /* groups this one can be nested in, indented by level: not itself and nothing that is nested in it */
  const targets = (parent?: string, depth = 0): Array<[string, string]> => childGroups(cfg.groups, parent).filter((x) => x.kind === "service" && x.id !== g.id)
    .flatMap((x) => [[x.id, "\u2003".repeat(depth) + (x.name || t("item.unnamed"))] as [string, string], ...targets(x.id, depth + 1)]);
  /* a name that is not possible here: shown while typing ("tab" on the way to "table"), but not taken over */
  const [refused, setRefused] = useState<string | null>(null);
  const nameBefore = useRef(g.name);
  const setName = (name: string) => {
    if (g.parent && isLayoutOption(name)) { setRefused(name); return; }
    setRefused(null); onChange({ name });
  };
  return (
    <div>
      <div className="mb-3 flex justify-end"><DocLink href={g.kind === "bookmark" ? "https://gethomepage.dev/configs/bookmarks/" : "https://gethomepage.dev/configs/services/#groups"} /></div>
      <FormField label={t("field.nameLabel")} hint={t("hint.itemName")}><Input value={refused ?? g.name} aria-invalid={refused !== null || undefined} onChange={(e) => setName(e.target.value)} onFocus={() => { nameBefore.current = g.name; }}
        onBlur={() => { setRefused(null); if (g.name !== nameBefore.current && cfg.groups.some((x) => x.id !== g.id && x.name === g.name && x.parent === g.parent)) onRenamed(); }} /></FormField>
      {refused !== null
        ? <p role="alert" className="mb-3 text-sm text-danger">{t("group.nameReserved", { name: refused.trim() })}</p>
        : g.parent && isLayoutOption(g.name) && <p role="status" className="mb-3 text-sm text-warn">{t("group.nameTaken", { name: g.name })}</p>}
      {g.kind === "service" && (
        <FormField label={t("group.parent")} hint={isLayoutOption(g.name) ? t("group.nameReserved", { name: g.name }) : t("group.parentHint")}>
          <Select value={g.parent ?? ""} onChange={(e) => onNest(e.target.value || undefined)}>
            <option value="">{t("group.topLevel")}</option>
            {targets().map(([id, name]) => <option key={id} value={id} disabled={isLayoutOption(g.name) && id !== g.parent}>{name}</option>)}
          </Select>
        </FormField>
      )}
      <FormField label={t("group.icon")} hint={iconHint("group.iconHint")}>
        <IconField name={g.name} value={g.icon} onChange={(v) => onChange({ icon: v })} iconStyle={cfg.settings.iconStyle} placeholder="mdi-server" />
      </FormField>
      <div className="grid grid-cols-2 gap-2">
        <FormField label="style" hint={t("hint.groupStyle")}>
          <Select value={g.style} onChange={(e) => onChange({ style: e.target.value })}>
            <option value="columns">columns</option><option value="row">row</option>
          </Select>
        </FormField>
        <FormField label="columns" hint={t("hint.groupColumns")}>
          <Select value={g.columns} onChange={(e) => onChange({ columns: Number(e.target.value) })}>
            {[...new Set([1, 2, 3, 4, 5, 6, 7, 8, g.columns])].map((n) => <option key={n} value={n}>{n}</option>)}
          </Select>
        </FormField>
      </div>
      {!g.parent && <FormField label="tab" hint={t("group.tabHint")}><Input value={g.tab} list="tab-names" onChange={(e) => onChange({ tab: e.target.value })} /></FormField>}
      <datalist id="tab-names">{tabsOf(cfg.groups).filter((x) => x !== g.tab).map((x) => <option key={x} value={x} />)}</datalist>
      <Toggle checked={g.header} onChange={(v) => onChange({ header: v })} label="header" hint={t("toggle.header")} />
      <FormField label="initiallyCollapsed" hint={t("hint.initiallyCollapsed")}>
        <Select value={g.initiallyCollapsed === null ? "" : String(g.initiallyCollapsed)} onChange={(e) => onChange({ initiallyCollapsed: e.target.value === "" ? null : e.target.value === "true" })}>
          <option value="">{t("opt.global")}</option><option value="true">true</option><option value="false">false</option>
        </Select>
      </FormField>
      {g.kind === "bookmark" && <Toggle checked={g.iconsOnly} onChange={(v) => onChange({ iconsOnly: v })} label="iconsOnly" hint={t("toggle.iconsOnly")} />}
      {g.kind === "service" && (
        <FormField label={t("group.equalHeights")} hint={t("group.equalHeightsHint")}>
          <Select value={g.useEqualHeights === null ? "" : String(g.useEqualHeights)}
            onChange={(e) => onChange({ useEqualHeights: e.target.value === "" ? null : e.target.value === "true" })}>
            <option value="">{t("opt.global")}</option><option value="true">true</option><option value="false">false</option>
          </Select>
        </FormField>
      )}
    </div>
  );
}

/** Tabs of the dashboard: rename, reorder and dissolve. Groups get their tab in their own form. */
function TabList({ cfg, setCfg }: { cfg: Config; setCfg: (update: CfgUpdate) => void }) {
  const t = useT();
  const tabs = tabsOf(cfg.groups);
  const setTabs = (fn: (gs: Group[]) => Group[]) => setCfg((c) => ({ ...c, groups: fn(c.groups) }));
  return (
    <div className="mt-6">
      <SubHead>{t("tabs.title")}</SubHead>
      <Hint className="mb-3">{t(tabs.length ? "tabs.hint" : "tabs.none")}</Hint>
      <SortableList ids={tabs} onReorder={(from: number, to: number) => setTabs((gs) => moveTab(gs, tabs[from], to))}>
        <ul>
          {tabs.map((tab) => (
            <SortableBox as="li" key={tab} id={tab} type="tab" className={`mb-2 flex items-start gap-1 bg-sunken/50 ${cardCls}`}>
              <DragHandle className="rounded p-2 text-muted hover:text-fg"><GripVertical size={14} aria-hidden="true" /></DragHandle>
              <TabName tab={tab} tabs={tabs} groups={cfg.groups.filter((g) => !g.parent && g.tab === tab).map((g) => g.name)} onRename={(to) => setTabs((gs) => renameTab(gs, tab, to))} />
              <IconBtn danger title={t("tabs.dissolve", { name: tab })} onClick={() => setTabs((gs) => renameTab(gs, tab, ""))}><Trash2 size={15} /></IconBtn>
            </SortableBox>
          ))}
        </ul>
      </SortableList>
    </div>
  );
}

/** Address of the background; with homepage's folder set also its pictures and an upload */
function BackgroundImage({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const t = useT();
  const { mode, imageDirs } = useAuth();
  const own = useOwnImages("images");
  const [uploaded, setUploaded] = useState(false);
  const [manage, setManage] = useState(false);
  return (
    <div className="mb-4">
      <FormField label="background" hint={t(mode === "server" ? "hint.backgroundOwn" : "hint.background")}><Input value={value} onChange={(e) => onChange(e.target.value)} /></FormField>
      {mode === "server" && (imageDirs.images
        ? (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <UploadButton kind="images" onDone={(path) => { own.reload(); onChange(path); setUploaded(true); }} />
              <Button size="sm" aria-expanded={manage} onClick={() => setManage(!manage)}>{t(manage ? "select.done" : "image.manage")}</Button>
            </div>
            {manage ? <ImageList kind="images" own={own} /> : <ImagesError own={own} />}
            {/* shortcut: loads the full pictures (up to 10 MB each), only those in view. Smaller copies from the server if large folders get slow */}
            {!manage && own.files.length > 0 && (
              <ul className="mt-2 grid max-h-60 grid-cols-[repeat(auto-fill,minmax(7rem,1fr))] gap-2 overflow-y-auto p-0.5">
                {own.files.map((path) => (
                  <li key={path}>
                    <button type="button" onClick={() => onChange(path)} title={path} aria-current={path === value ? "true" : undefined}
                      className={cx("block w-full overflow-hidden rounded-lg border bg-sunken text-left transition-colors hover:border-accent", path === value ? "border-accent ring-2 ring-accent/40" : "border-line-soft")}>
                      <img src={localImageUrl(path, imageDirs) ?? undefined} alt="" loading="lazy" decoding="async" className="h-16 w-full object-cover" />
                      <span className="block truncate px-2 py-1 font-mono text-xs text-fg-2">{path.slice(path.lastIndexOf("/") + 1)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </>
        )
        : <Hint>{t("image.off")}</Hint>)}
      <span role="status">{uploaded && <Hint>{t("image.restart")}</Hint>}</span>
    </div>
  );
}

/** Taken over on leaving the field: while typing, a name in between could be that of another tab and merge the two */
function TabName({ tab, tabs, groups, onRename }: { tab: string; tabs: string[]; groups: string[]; onRename: (to: string) => void }) {
  const t = useT();
  const [name, setName] = useState(tab);
  const to = name.trim();
  return (
    <div className="min-w-0 flex-1">
      <Input value={name} aria-label={t("tabs.name", { name: tab })} onChange={(e) => setName(e.target.value)}
        onBlur={() => { if (to && to !== tab) onRename(to); else setName(tab); }}
        onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); if (e.key === "Escape") { e.stopPropagation(); setName(tab); } }} />
      <Hint className="mt-1">{groups.join(", ")}</Hint>
      {to !== tab && tabs.includes(to) && <p role="status" className="mt-1 text-[0.8125rem] text-warn">{t("tabs.merge", { name: to })}</p>}
    </div>
  );
}

export function GlobalPanel({ cfg, setCfg, setSettings, category }: { cfg: Config; setCfg: (update: CfgUpdate) => void; setSettings: (patch: Partial<Settings>) => void; category: string | null }) {
  const t = useT();
  const s = cfg.settings;
  const iconHint = useIconHint();
  const setBg = (p: Partial<Background>) => setCfg((c) => ({ ...c, background: { ...c.background, ...p } }));
  const setK8s = (p: Partial<Kubernetes>) => setCfg((c) => ({ ...c, kubernetes: { ...c.kubernetes, ...p } }));
  const setQl = (p: Partial<Quicklaunch>) => setCfg((c) => ({ ...c, quicklaunch: { ...c.quicklaunch, ...p } }));
  return (
    <SectionFilter.Provider value={category}>
    <>
      <Section id="templates" intro={t("sec.templates.intro")} title={t("sec.templates")}><TemplatesPanel cfg={cfg} /></Section>

      <Section id="look" intro={t("sec.look.intro")} doc="https://gethomepage.dev/configs/settings/" title={t("sec.look")}><LookControls cfg={cfg} /></Section>

      <Section id="general" intro={t("sec.general.intro")} doc="https://gethomepage.dev/configs/settings/" title={t("sec.general")}>
        <FormField label="title" hint={t("hint.title")}><Input value={s.title} onChange={(e) => setSettings({ title: e.target.value })} /></FormField>
        <FormField label="description" hint={t("hint.description")}><Input value={s.description} onChange={(e) => setSettings({ description: e.target.value })} /></FormField>
        <div className="grid grid-cols-2 gap-2">
          <FormField label="language" hint={t("hint.language")}><Select value={s.language || "en"} onChange={(e) => setSettings({ language: e.target.value === "en" ? "" : e.target.value })}>{LANGUAGES.map((l) => <option key={l}>{l}</option>)}</Select></FormField>
          <FormField label="target" hint={t("hint.target")}><Select value={s.target} onChange={(e) => setSettings({ target: e.target.value })}>{["_blank", "_self", "_top"].map((x) => <option key={x}>{x}</option>)}</Select></FormField>
        </div>
        <FormField label="favicon" hint={isIconName(s.favicon) ? <span className="text-warn">{t("favicon.noName")}</span> : iconHint("hint.favicon")}>
          <IconField favicon name="favicon" value={s.favicon} onChange={(favicon) => setSettings({ favicon })} />
        </FormField>
        <FormField label="startUrl" hint={t("hint.startUrl")}><Input value={s.startUrl} onChange={(e) => setSettings({ startUrl: e.target.value })} /></FormField>
        <FormField label="base" hint={t("hint.base")}><Input value={s.base} onChange={(e) => setSettings({ base: e.target.value })} /></FormField>
        <FormField label="instanceName" hint={t("hint.instanceName")}><Input value={s.instanceName} onChange={(e) => setSettings({ instanceName: e.target.value })} /></FormField>
      </Section>

      <Section id="background" intro={t("sec.background.intro")} doc="https://gethomepage.dev/configs/settings/#background-image" title={t("sec.background")}>
        <BackgroundImage value={cfg.background.image} onChange={(image) => setBg({ image })} />
        <BackgroundControls cfg={cfg} />
      </Section>

      <Section id="layout" intro={t("sec.layout.intro")} doc="https://gethomepage.dev/configs/settings/#layout" title={t("sec.layout")}>
        <ArrangementPanel>
          <LayoutControls cfg={cfg} />
          <TabList cfg={cfg} setCfg={setCfg} />
        </ArrangementPanel>
      </Section>

      <Section id="behavior" intro={t("sec.behavior.intro")} doc="https://gethomepage.dev/configs/settings/" title={t("sec.behavior")}>
        <Toggle checked={s.showStats} onChange={(v) => setSettings({ showStats: v })} label="showStats" hint={t("toggle.showStats")} />
        <Toggle checked={s.hideErrors} onChange={(v) => setSettings({ hideErrors: v })} label="hideErrors" hint={t("toggle.hideErrors")} />
        <Toggle checked={s.hideVersion} onChange={(v) => setSettings({ hideVersion: v })} label="hideVersion" hint={t("toggle.hideVersion")} />
        <Toggle checked={s.disableUpdateCheck} onChange={(v) => setSettings({ disableUpdateCheck: v })} label="disableUpdateCheck" hint={t("toggle.disableUpdateCheck")} />
        <Toggle checked={s.disableIndexing} onChange={(v) => setSettings({ disableIndexing: v })} label="disableIndexing" hint={t("toggle.disableIndexing")} />
      </Section>

      <Section id="quicklaunch" intro={t("sec.quicklaunch.intro")} doc="https://gethomepage.dev/configs/settings/#quick-launch" title={t("sec.quicklaunch")}>
        <Toggle checked={cfg.quicklaunch.enabled} onChange={(v) => setQl({ enabled: v })} label={t("ql.write")} hint={t("toggle.qlWrite")} />
        {cfg.quicklaunch.enabled && (
          <>
            <FormField label="provider" hint={t("hint.qlProvider")}>
              <Select value={cfg.quicklaunch.provider} onChange={(e) => setQl({ provider: e.target.value })}>
                <option value="">{t("opt.searchWidget")}</option>{["google", "duckduckgo", "bing", "baidu", "brave", "custom"].map((p) => <option key={p}>{p}</option>)}
              </Select>
            </FormField>
            {cfg.quicklaunch.provider === "custom" && <>
              <FormField label="url" hint={t("hint.qlUrl")}><Input value={cfg.quicklaunch.url} placeholder="https://www.ecosia.org/search?q=" onChange={(e) => setQl({ url: e.target.value })} /></FormField>
              <FormField label="target" hint={t("hint.qlTarget")}>
                <Select value={cfg.quicklaunch.target} onChange={(e) => setQl({ target: e.target.value })}>
                  <option value="">{t("opt.global")}</option>{["_blank", "_self", "_top"].map((x) => <option key={x}>{x}</option>)}
                </Select>
              </FormField>
              <FormField label="suggestionUrl" hint={t("ql.suggestionUrlHint")}><Input value={cfg.quicklaunch.suggestionUrl} onChange={(e) => setQl({ suggestionUrl: e.target.value })} /></FormField>
            </>}
            <Toggle checked={cfg.quicklaunch.searchDescriptions} onChange={(v) => setQl({ searchDescriptions: v })} label="searchDescriptions" hint={t("toggle.searchDescriptions")} />
            <Toggle checked={cfg.quicklaunch.hideInternetSearch} onChange={(v) => setQl({ hideInternetSearch: v })} label="hideInternetSearch" hint={t("toggle.hideInternetSearch")} />
            <FormField label="showSearchSuggestions" hint={t("toggle.showSearchSuggestions")}>
              <Select value={String(cfg.quicklaunch.showSearchSuggestions || "")} onChange={(e) => setQl({ showSearchSuggestions: e.target.value })}>
                <option value="">{t("opt.searchWidget")}</option><option>true</option><option>false</option>
              </Select>
            </FormField>
            <Toggle checked={cfg.quicklaunch.hideVisitURL} onChange={(v) => setQl({ hideVisitURL: v })} label="hideVisitURL" hint={t("toggle.hideVisitURL")} />
            <FormField label="mobileButtonPosition" hint={t("ql.mobileHint")}>
              <Select value={cfg.quicklaunch.mobileButtonPosition} onChange={(e) => setQl({ mobileButtonPosition: e.target.value })}>
                <option value="">{t("opt.off")}</option>{["top-left", "top-right", "bottom-left", "bottom-right"].map((p) => <option key={p}>{p}</option>)}
              </Select>
            </FormField>
          </>
        )}
      </Section>

      <Section id="docker" intro={t("sec.docker.intro")} doc="https://gethomepage.dev/configs/docker/" title={t("sec.dockerServers")} right={
        <button onClick={() => setCfg((c) => ({ ...c, dockerServers: [...(c.dockerServers || []), newDockerServer(`docker-${(c.dockerServers || []).length + 1}`)] }))}
          className={addBtn}>+ {t("sec.dockerAdd")}</button>}>
        <Hint className="mb-2">{t("sec.dockerServersHint")}</Hint>
        {!(cfg.dockerServers || []).length && <Hint className="mb-2">{t("sec.dockerEmpty")}</Hint>}
        {(cfg.dockerServers || []).map((d, i) => {
          const patch = (p: Partial<DockerServer>) => setCfg((c) => ({ ...c, dockerServers: c.dockerServers.map((x, j) => (j === i ? { ...x, ...p } : x)) }));
          return (
            <div key={d.id} className={`mb-3 bg-sunken/50 ${cardCls}`}>
              <div className="flex items-center gap-1 mb-2">
                <Input aria-label={t("field.nameLabel")} value={d.name} onChange={(e) => patch({ name: e.target.value })} placeholder="my-docker" />
                <IconBtn danger title={t("tip.deleteItem")} onClick={() => setCfg((c) => ({ ...c, dockerServers: c.dockerServers.filter((_, j) => j !== i) }))}><Trash2 size={15} /></IconBtn>
              </div>
              <FormField label={t("docker.mode")} hint={t("docker.modeHint")}>
                <Select value={d.mode} onChange={(e) => patch({ mode: e.target.value })}>
                  <option value="socket">socket</option><option value="host">host</option>
                </Select>
              </FormField>
              {d.mode === "socket" ? (
                <FormField label="socket" hint={t("docker.socketHint")}><Input value={d.socket} onChange={(e) => patch({ socket: e.target.value })} /></FormField>
              ) : (
                <>
                  <div className="flex gap-2">
                    <div className="flex-1 min-w-0"><FormField label="host" hint={t("docker.hostHint")}><Input value={d.host} onChange={(e) => patch({ host: e.target.value })} placeholder="dockerproxy" /></FormField></div>
                    <div className="w-20 shrink-0"><FormField label="port" hint={t("docker.portHint")}><Input value={d.port} onChange={(e) => patch({ port: e.target.value })} placeholder="2375" /></FormField></div>
                  </div>
                  <FormField label="protocol" hint={t("docker.protocolHint")}>
                    <Select value={d.protocol} onChange={(e) => patch({ protocol: e.target.value })}>
                      <option value="">{t("opt.auto")}</option><option value="http">http</option><option value="https">https</option>
                    </Select>
                  </FormField>
                  <div className="grid grid-cols-3 gap-2">
                    <FormField label="caFile" hint={t("docker.tlsFileHint")}><Input value={d.tlsCa} onChange={(e) => patch({ tlsCa: e.target.value })} /></FormField>
                    <FormField label="certFile" hint={t("docker.tlsFileHint")}><Input value={d.tlsCert} onChange={(e) => patch({ tlsCert: e.target.value })} /></FormField>
                    <FormField label="keyFile" hint={t("docker.tlsFileHint")}><Input value={d.tlsKey} onChange={(e) => patch({ tlsKey: e.target.value })} /></FormField>
                  </div>
                  <MicroHead>headers</MicroHead>
                  <KeyValueRows of={`docker ${d.name}`} rows={d.headers || []} onChange={(rows) => patch({ headers: rows })} keyPlaceholder="Authorization" />
                  <button onClick={() => patch({ headers: [...(d.headers || []), ["", ""]] })} className={`${addBtn} mt-1`}>+ header</button>
                </>
              )}
              <Toggle checked={d.swarm} onChange={(v) => patch({ swarm: v })} label="swarm" hint={t("toggle.swarm")} />
            </div>
          );
        })}
      </Section>

      <Section id="proxmox" intro={t("sec.proxmox.intro")} doc="https://gethomepage.dev/configs/proxmox/" title={t("sec.proxmoxNodes")} right={
        <button onClick={() => setCfg((c) => ({ ...c, proxmoxNodes: [...c.proxmoxNodes, newProxmoxNode(c.proxmoxNodes.length ? `pve-${c.proxmoxNodes.length + 1}` : "pve")] }))}
          className={addBtn}>+ {t("sec.proxmoxAdd")}</button>}>
        {!cfg.proxmoxNodes.length && <Hint className="mb-2">{t("sec.proxmoxEmpty")}</Hint>}
        {cfg.proxmoxNodes.map((n) => {
          const patch = (p: Partial<ProxmoxNode>) => setCfg((c) => ({ ...c, proxmoxNodes: c.proxmoxNodes.map((x) => (x.id === n.id ? { ...x, ...p } : x)) }));
          return (
            <div key={n.id} className={`mb-3 bg-sunken/50 ${cardCls}`}>
              <div className="flex items-end gap-1">
                <div className="min-w-0 flex-1"><FormField label={t("proxmox.node")} hint={t("proxmox.nodeHint")}><Input value={n.name} onChange={(e) => patch({ name: e.target.value })} placeholder="pve" /></FormField></div>
                <div className="mb-4 self-start pt-7"><IconBtn danger title={t("tip.deleteItem")} onClick={() => setCfg((c) => ({ ...c, proxmoxNodes: c.proxmoxNodes.filter((x) => x.id !== n.id) }))}><Trash2 size={15} /></IconBtn></div>
              </div>
              <FormField label="url" hint={t("proxmox.urlHint")}><Input value={n.url} onChange={(e) => patch({ url: e.target.value })} placeholder="https://pve.host:8006" /></FormField>
              <FormField label="token" hint={t("proxmox.tokenHint")}><Input value={n.token} onChange={(e) => patch({ token: e.target.value })} placeholder="user@pam!homepage" /></FormField>
              <FormField label="secret" hint={t("proxmox.secretHint")}><SecretInput value={n.secret} onChange={(e) => patch({ secret: e.target.value })} /></FormField>
              {isPlainSecret("secret", n.secret) && <div className="-mt-3"><SecretNote name={`proxmox ${n.name} secret`} value={n.secret} onMove={(secret) => patch({ secret })} /></div>}
            </div>
          );
        })}
      </Section>

      <Section id="kubernetes" intro={t("sec.kubernetes.intro")} doc="https://gethomepage.dev/configs/kubernetes/" title={t("sec.kubernetes")}>
        <FormField label="mode" hint={t("k8s.modeHint")}>
          <Select value={cfg.kubernetes.mode || "disabled"} onChange={(e) => setK8s({ mode: e.target.value === "disabled" ? "" : e.target.value })}>
            {["disabled", "default", "cluster"].map((x) => <option key={x}>{x}</option>)}
          </Select>
        </FormField>
        <div className="grid grid-cols-3 gap-2">
          {([["ingress", "true"], ["traefik", "false"], ["gateway", "false"]] as const).map(([k, def]) => (
            <FormField key={k} label={k} hint={t(`k8s.${k}Hint`)}>
              <Select value={String(cfg.kubernetes[k] ?? def)} onChange={(e) => setK8s({ [k]: e.target.value === def ? null : e.target.value === "true" })}>
                <option>true</option><option>false</option>
              </Select>
            </FormField>
          ))}
        </div>
      </Section>

      <Section id="providers" intro={t("sec.providers.intro")} doc="https://gethomepage.dev/configs/settings/#providers" title={t("sec.providers")} right={
        <button onClick={() => setCfg((c) => ({ ...c, providers: [...c.providers, ["", ""]] }))} className={addBtn}>+ {t("ql.addProvider")}</button>}>
        <KeyValueRows of="provider" rows={cfg.providers} onChange={(rows) => setCfg((c) => ({ ...c, providers: rows }))} keyPlaceholder="openweathermap" valuePlaceholder="apikey" secret />
        <Hint className="mt-2">{t("hint.providers")}</Hint>
      </Section>

      <Section id="images" intro={t("sec.images.intro")} title={t("sec.images")}><ImagesPanel /></Section>

      <Section id="log" intro={t("sec.log.intro")} title={t("sec.log")}><LogPanel /></Section>

      {!category && <Hint>{t("hint.notCovered")}</Hint>}
    </>
    </SectionFilter.Provider>
  );
}
