// Dialog for editing a configuration file as text. Being modal, neither the forms nor another file can change underneath it.
import { useEffect, useRef, useState } from "react";
import { applyEditedText, entryAt, changeEnd, lossyFiles, workingText, fileError, isYamlName } from "@hpe/core";
import { useEditor, useT } from "./context";
import { textareaCls } from "./forms-ui";
import { Button, Dialog, useConfirm } from "./ui";

export function YamlEditDialog({ file, onClose }: { file: string; onClose: () => void }) {
  const t = useT();
  const ask = useConfirm();
  const { cfg, files, setCfg, setSelected, setInfoSel } = useEditor();
  /* A file that cannot be read is repaired in its own text, the generated one has nothing of it */
  const [broken] = useState(() => cfg.edited?.[file] === undefined && isYamlName(file) && !!cfg.raw?.[file] && !!fileError(file, cfg.raw[file], t));
  /* a text field only knows \n, so compare with that */
  const [before] = useState(() => (broken ? cfg.raw[file] : workingText(cfg, file, (files as Record<string, string>)[file])).replace(/\r\n/g, "\n"));
  const [lossy] = useState(() => lossyFiles(cfg, file).filter((f) => !broken || f !== file));
  const [text, setText] = useState(before);
  const changedAt = useRef(0); // where the last change was made
  const [error, setError] = useState("");
  const dirty = text !== before;

  useEffect(() => {
    if (!dirty) return;
    const stay = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", stay);
    return () => window.removeEventListener("beforeunload", stay);
  }, [dirty]);

  const close = async () => {
    if (!dirty || await ask({ title: t("confirm.title"), message: t("edit.discard", { file }), confirmLabel: t("edit.discardButton"), cancelLabel: t("edit.keep") })) onClose();
  };
  const apply = () => {
    if (dirty) {
      const r = applyEditedText(cfg, file, text, t);
      if (r.error) { setError(r.error); return; }
      setCfg(r.cfg);
      /* the list goes to the entry changed last; without one (a title, a comment at the top) it stays where it is */
      const entry = entryAt(r.cfg, file, text, changedAt.current);
      if (entry && "infoId" in entry) setInfoSel(entry.infoId); else if (entry) setSelected(entry);
    }
    onClose();
  };

  return (
    <Dialog open onOpenChange={(o) => { if (!o) void close(); }} title={t("edit.title", { file })} description={t("edit.hint")} size="lg"
      footer={<><Button onClick={close}>{t("confirm.cancel")}</Button><Button variant="primary" onClick={apply}>{t("edit.apply")}</Button></>}>
      {lossy.length > 0 && <p role="alert" className="mb-2 text-sm text-warn">{t("edit.lossy", { files: lossy.join(", ") })}</p>}
      <textarea value={text} onChange={(e) => { changedAt.current = changeEnd(text, e.target.value); setText(e.target.value); setError(""); }} aria-label={t("edit.title", { file })} aria-invalid={!!error || undefined}
        aria-describedby={error ? "yaml-edit-error" : undefined} autoFocus spellCheck={false} autoCapitalize="off" autoCorrect="off" wrap="off" className={`${textareaCls} block h-[55vh] resize-none text-xs leading-relaxed`} />
      {error && <p id="yaml-edit-error" role="alert" className="mt-2 text-sm text-danger">{error}</p>}
    </Dialog>
  );
}
