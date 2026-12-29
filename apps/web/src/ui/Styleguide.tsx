import { useState } from 'react';
import { Plus, Trash2, Settings2 } from 'lucide-react';
import {
  Button, Dialog, Field, IconButton, Kbd, Pill, Select, Switch, TabPanel, Tabs, TextInput,
} from './index';

const SWATCHES: Array<[string, string]> = [
  ['bg', 'bg-bg'], ['surface', 'bg-surface'], ['sunken', 'bg-sunken'], ['line', 'bg-line'], ['line-soft', 'bg-line-soft'],
  ['fg', 'bg-fg'], ['fg-2', 'bg-fg-2'], ['muted', 'bg-muted'], ['faint', 'bg-faint'],
  ['accent', 'bg-accent'], ['accent-strong', 'bg-accent-strong'], ['danger', 'bg-danger'], ['success', 'bg-success'], ['warn', 'bg-warn'],
];

/** Development page (?styleguide): all building blocks in both themes, for checking contrast and size. */
export default function Styleguide() {
  const [tab, setTab] = useState('allgemein');
  const [on, setOn] = useState(true);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('Sonarr');

  return (
    <div className="h-full overflow-auto">
      <div className="mx-auto max-w-5xl space-y-8 p-6">
        <header className="flex flex-wrap items-center gap-4">
          <h1 className="text-xl font-semibold">Styleguide</h1>
          <span className="text-sm text-muted">Bausteine des Editors</span>
        </header>

        <section aria-labelledby="sg-colors">
          <h2 id="sg-colors" className="mb-3 text-lg font-semibold">Farben</h2>
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
            {SWATCHES.map(([n, cls]) => (
              <li key={n} className="rounded-md border border-line-soft p-2 text-xs">
                <div className={`mb-1 h-8 rounded border border-line-soft ${cls}`} />{n}
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="sg-type" className="space-y-1">
          <h2 id="sg-type" className="mb-3 text-lg font-semibold">Schrift</h2>
          <p className="text-xl">Überschrift 20 px (1,25 rem)</p>
          <p className="text-lg">Zwischenüberschrift 18 px</p>
          <p className="text-base">Fließtext 16 px</p>
          <p className="text-sm">Standardtext und Felder 14 px</p>
          <p className="text-xs text-muted">Hinweise und Beschriftungen 13 px, nie kleiner</p>
          <p className="font-mono text-sm">services.yaml · icon: sonarr.png · Fira Code</p>
        </section>

        <section aria-labelledby="sg-buttons">
          <h2 id="sg-buttons" className="mb-3 text-lg font-semibold">Schaltflächen</h2>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="primary">Veröffentlichen</Button>
            <Button>Abbrechen</Button>
            <Button variant="ghost">Zurück</Button>
            <Button variant="danger"><Trash2 size={16} /> Löschen</Button>
            <Button disabled>Deaktiviert</Button>
            <Button size="sm"><Plus size={14} /> Klein</Button>
            <IconButton label="Einstellungen"><Settings2 size={18} /></IconButton>
            <IconButton label="Hinzufügen" variant="secondary"><Plus size={18} /></IconButton>
            <Kbd>Strg K</Kbd>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <Pill>neutral</Pill><Pill tone="accent">Entwurf</Pill><Pill tone="success">online</Pill><Pill tone="warn">Warnung</Pill><Pill tone="danger">Fehler</Pill>
          </div>
        </section>

        <section aria-labelledby="sg-forms">
          <h2 id="sg-forms" className="mb-3 text-lg font-semibold">Formularfelder</h2>
          <div className="grid gap-x-4 sm:grid-cols-2">
            <Field label="Name" hint="Wird als Titel der Kachel angezeigt.">{(p) => <TextInput {...p} value={name} onChange={(e) => setName(e.target.value)} />}</Field>
            <Field label="Icon" hint="png, mdi-, si- oder sh-">{(p) => <TextInput {...p} mono placeholder="sonarr.png" />}</Field>
            <Field label="URL" error="Keine gültige URL (http:// oder https://).">{(p) => <TextInput {...p} mono invalid defaultValue="http:/nas" />}</Field>
            <Field label="Widget-Typ">{(p) => <Select {...p} defaultValue="sonarr"><option>sonarr</option><option>radarr</option></Select>}</Field>
          </div>
          <Switch checked={on} onCheckedChange={setOn} label="Statistiken anzeigen" hint="Zeigt CPU und Speicher des Containers." />
        </section>

        <section aria-labelledby="sg-tabs">
          <div>
            <h2 id="sg-tabs" className="mb-3 text-lg font-semibold">Tabs mit Markierung</h2>
            <Tabs value={tab} onValueChange={setTab} items={[
              { value: 'allgemein', label: 'Allgemein' }, { value: 'erreichbar', label: 'Erreichbarkeit', marked: true },
              { value: 'docker', label: 'Docker', marked: true }, { value: 'widget', label: 'Widget' },
            ]}>
              <TabPanel value="allgemein"><p className="text-sm text-muted">Felder für „Allgemein“.</p></TabPanel>
              <TabPanel value="erreichbar"><p className="text-sm text-muted">Ping und Statusmonitor sind konfiguriert.</p></TabPanel>
              <TabPanel value="docker"><p className="text-sm text-muted">Docker-Container zugeordnet.</p></TabPanel>
              <TabPanel value="widget"><p className="text-sm text-muted">Kein Widget gewählt.</p></TabPanel>
            </Tabs>
          </div>
        </section>

        <section aria-labelledby="sg-dialog">
          <h2 id="sg-dialog" className="mb-3 text-lg font-semibold">Dialog</h2>
          <Button onClick={() => setOpen(true)}>Dialog öffnen</Button>
          <Dialog open={open} onOpenChange={setOpen} title="Eintrag löschen?" description="Dieser Schritt lässt sich mit Strg+Z rückgängig machen."
            footer={<><Button onClick={() => setOpen(false)}>Abbrechen</Button><Button variant="danger" onClick={() => setOpen(false)}>Löschen</Button></>}>
            <p className="text-sm text-muted">Gruppe „Media“, mit Widget „sonarr“.</p>
          </Dialog>
        </section>
      </div>
    </div>
  );
}
