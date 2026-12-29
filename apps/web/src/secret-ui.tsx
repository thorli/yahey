// Dialog that moves a secret out of the YAML files: shows what to add on the machine of homepage and puts the placeholder in.
import { useState } from "react";
import { AlertTriangle, Check, Copy, Eye, EyeOff } from "lucide-react";
import { canMoveSecret, secretName, secretSteps } from '@hpe/core';
import type { SecretPlace } from '@hpe/core';
import { useCopied } from './clipboard';
import { useEditor, useT } from './context';
import { Button, Dialog, IconButton, Segmented } from './ui';

function CopyBox({ text, shown }: { text: string; shown: string }) {
  const t = useT();
  const { copied, copy } = useCopied();
  return (
    <div className="flex items-start gap-1 rounded-lg border border-line-soft bg-sunken p-2 pl-3">
      <pre className="min-w-0 flex-1 whitespace-pre-wrap break-all py-1 font-mono text-xs text-fg">{shown}</pre>
      <IconButton size="sm" label={t("tip.copy")} onClick={() => copy(text)}>{copied ? <Check size={15} /> : <Copy size={15} />}</IconButton>
    </div>
  );
}

function SecretDialog({ label, value, onClose, onMove }: { label: string; value: string; onClose: () => void; onMove: (placeholder: string) => void }) {
  const t = useT();
  const { cfg } = useEditor();
  const [place, setPlace] = useState<SecretPlace>("env");
  const [shown, setShown] = useState(false);
  const name = secretName(label, place, JSON.stringify(cfg));
  const placeholder = `{{${name}}}`;
  const ok = canMoveSecret(value);
  const text = secretSteps(name, value, place), masked = secretSteps(name, "••••••••", place);
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }} title={t("secret.title")} description={t("secret.desc")} size="md"
      footer={<><Button onClick={onClose}>{t("confirm.cancel")}</Button><Button variant="primary" disabled={!ok} onClick={() => onMove(placeholder)}>{t("secret.insert")}</Button></>}>
      {!ok ? <p className="text-sm text-warn">{t("secret.cannot")}</p> : (
        <div className="space-y-4 text-sm text-fg">
          <div className="flex items-center justify-between gap-2">
            <Segmented label={t("secret.place")} value={place} onChange={setPlace}
              options={[{ value: "env", text: t("secret.env"), title: t("secret.env") }, { value: "file", text: t("secret.file"), title: t("secret.file") }]} />
            <IconButton size="sm" label={t("field.showSecret")} aria-pressed={shown} onClick={() => setShown((s) => !s)}>{shown ? <EyeOff size={15} /> : <Eye size={15} />}</IconButton>
          </div>
          <ol className="list-decimal space-y-3 pl-5">
            {text.map((s, i) => <li key={s.where}><p className="mb-1">{t(`secret.step.${s.where}`)}</p><CopyBox text={s.text} shown={shown ? s.text : masked[i].text} /></li>)}
            <li><p className="mb-1">{t("secret.step.restart")}</p><CopyBox text="docker compose up -d homepage" shown="docker compose up -d homepage" /></li>
            <li>{t("secret.step.insert")} <code className="break-all font-mono text-xs">{placeholder}</code></li>
          </ol>
          <p className="text-[0.8125rem] leading-snug text-muted">{t("secret.notEncrypted")} {t("secret.backups")}</p>
        </div>
      )}
    </Dialog>
  );
}

/** Vault of lucide looks like a crossed box at this size */
const SafeIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="3" y="3" width="18" height="16" rx="2" /><circle cx="12" cy="11" r="3.5" /><path d="M12 7.5V6M12 16v-1.5M8.5 11H7M17 11h-1.5M7 19v2M17 19v2" />
  </svg>
);

/** Below a field with a secret in plain text. `name` is what the placeholder is named after. */
export function SecretNote({ name, value, onMove }: { name: string; value: string; onMove: (placeholder: string) => void }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  return (
    <div className="mb-3 mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 pl-0.5 text-[0.8125rem] text-muted">
      <span className="inline-flex items-center gap-1.5"><AlertTriangle size={15} aria-hidden="true" className="shrink-0 text-warn" />{t("secret.plain")}</span>
      <button type="button" onClick={() => setOpen(true)} className="inline-flex min-h-6 items-center gap-1.5 rounded-full bg-accent/10 px-2.5 text-accent hover:bg-accent/20"><SafeIcon />{t("secret.move")}</button>
      {open && <SecretDialog label={name} value={value} onClose={() => setOpen(false)} onMove={(v) => { setOpen(false); onMove(v); }} />}
    </div>
  );
}
