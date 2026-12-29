// Dialog for reading in existing configuration files (folder, files or pasted text).
import { useState, useEffect, useRef } from "react";
import { IMPORT_FILES, detectFileKind, errText, applyImportFile, applyImportBatch, importedOverLive, keepLayout } from '@hpe/core';
import { useT, useEditor } from './context';
import { FormField, SubHead, Hint } from './forms-ui';
import { useSync } from './sync';
import { Dialog, Select } from './ui';


/* ---------------------- Importdialog ---------------------- */

interface ImportMsg { level: string; text: string }

const MAX_FILES = 100;
const MAX_SIZE = 1024 * 1024;

export function ImportDialog() {
  const t = useT();
  const { cfg, setCfg, setSelected, setImportOpen } = useEditor();
  const [importMode, setImportMode] = useState("folder");
  const [importType, setImportType] = useState("auto");
  const [importText, setImportText] = useState("");
  const [importMsgs, setImportMsgs] = useState<ImportMsg[]>([]);
  const dirRef = useRef<HTMLInputElement | null>(null);
  /* With a server, the comparison state stays that of the live files: the import is then a change that can be published.
     Without one, the imported files are the new starting point. */
  const server = !!useSync()?.enabled;
  const take = (next: typeof cfg) => setCfg(server ? importedOverLive(cfg, next, t) : next);
  const filesRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => { if (dirRef.current) { dirRef.current.webkitdirectory = true; (dirRef.current as HTMLInputElement & { directory?: boolean }).directory = true; } }, []);

  const doImportPaste = () => {
    try {
      const r = applyImportFile(cfg, importType === "auto" ? t("import.pasted") : importType, importText, t, importType);
      const settings = (importType === "auto" ? detectFileKind(t("import.pasted"), importText) : importType) === "settings.yaml";
      take(settings ? r.cfg : keepLayout(cfg, r.cfg)); setImportMsgs(r.msgs); setSelected(null);
      if (r.msgs.every((m) => m.level !== "err")) setImportText("");
    } catch (err) {
      setImportMsgs([{ level: "err", text: t("import.parseError", { file: "?", reason: errText(err) }) }]);
    }
  };

  const doImportFiles = async (fileList: FileList | null) => {
    try {
      const all: File[] = Array.from(fileList || []);
      if (!all.length) { setImportMsgs([{ level: "err", text: t("import.folderEmpty") }]); return; }
      const wanted = all.filter((f) => /\.(ya?ml|css|js|txt|conf|json)$/i.test(f.name));
      const matching = wanted.filter((f) => f.size < MAX_SIZE);
      const tooLarge = wanted.filter((f) => f.size >= MAX_SIZE).slice(0, 8).map((f) => ({ level: "warn", text: t("import.tooLarge", { file: f.name }) }));
      const candidates = matching.slice(0, MAX_FILES); // a wrong folder (a whole project) must not be read completely
      if (!candidates.length) {
        setImportMsgs(tooLarge.length ? tooLarge : all.slice(0, 8).map((f) => ({ level: "skip", text: t("import.skipped", { file: f.name }) })));
        return;
      }
      /* Read each file individually so that an access error does not abort the whole run. */
      const results = await Promise.all(candidates.map(async (f) => {
        const name = f.webkitRelativePath || f.name;
        try { return { name, text: await f.text(), error: "" }; }
        catch (err) { return { name, text: "", error: errText(err) }; }
      }));
      const failed = results.filter((r) => r.error);
      const entries = results.filter((r) => !r.error);
      const known = entries.filter((e) => detectFileKind(e.name, e.text));
      const unknown = entries.filter((e) => !detectFileKind(e.name, e.text));
      const r = applyImportBatch(cfg, known, t);
      take(r.cfg); setSelected(null);
      setImportMsgs([
        ...(matching.length > MAX_FILES ? [{ level: "warn", text: t("import.tooMany", { count: MAX_FILES }) }] : []),
        ...tooLarge,
        ...r.msgs,
        ...unknown.map((e) => ({ level: "skip", text: t("import.skipped", { file: e.name.split("/").pop() }) })),
        ...failed.map((e) => ({ level: "err", text: t("import.readError", { file: e.name.split("/").pop(), reason: e.error }) })),
      ]);
    } catch (err) {
      setImportMsgs([{ level: "err", text: t("import.readError", { file: "?", reason: errText(err) }) }]);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => { if (!o) { setImportOpen(false); setImportMsgs([]); } }} title={t("import.title")} size="lg">
        <div className="flex gap-1 mb-3">
          {[["folder", "import.mode.folder"], ["files", "import.mode.files"], ["paste", "import.mode.paste"]].map(([m, key]) => (
            <button key={m} onClick={() => { setImportMode(m); setImportMsgs([]); }}
              className={`text-xs px-3 py-1 rounded ${importMode === m ? "bg-slate-800 text-sky-300" : "text-slate-400 hover:bg-slate-800/60"}`}>{t(key)}</button>
          ))}
        </div>

        {importMode !== "paste" ? (
          <>
            <p className="text-xs text-slate-400 mb-3">{t("import.folderHint")}</p>
            <div className="flex flex-wrap gap-2 mb-3">
              {IMPORT_FILES.map((f) => <span key={f} className="font-mono text-xs px-2 py-0.5 rounded border border-slate-700 text-slate-400">{f}</span>)}
            </div>
            {importMode === "folder" ? (
              <button onClick={() => dirRef.current?.click()} className="px-3 py-1.5 rounded bg-sky-600 hover:bg-sky-700 text-white text-sm">{t("import.chooseFolder")}</button>
            ) : (
              <button onClick={() => filesRef.current?.click()} className="px-3 py-1.5 rounded bg-sky-600 hover:bg-sky-700 text-white text-sm">{t("import.chooseFiles")}</button>
            )}
            <input ref={dirRef} type="file" multiple className="hidden"
              onChange={(e) => { doImportFiles(e.target.files); e.target.value = ""; }} />
            <input ref={filesRef} type="file" multiple className="hidden"
              onChange={(e) => { doImportFiles(e.target.files); e.target.value = ""; }} />
            <Hint className="mt-3">{t("import.warnSettings")}</Hint>
          </>
        ) : (
          <>
            <FormField label={t("import.type")}>
              <Select value={importType} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setImportType(e.target.value)}>
                <option value="auto">{t("import.autoDetect")}</option>
                {IMPORT_FILES.map((f) => <option key={f} value={f}>{f}</option>)}
              </Select>
            </FormField>
            <p className="text-xs text-slate-400 mb-2">{t("import.desc")}</p>
            <textarea value={importText} onChange={(e) => setImportText(e.target.value)} rows={11} placeholder={t("import.placeholder")}
              className="w-full bg-slate-950 border border-slate-700 rounded p-2 font-mono text-xs text-slate-200 outline-none focus:border-sky-500" />
            <button onClick={doImportPaste} className="px-3 py-1.5 rounded bg-sky-600 hover:bg-sky-700 text-white text-sm mt-3">{t("import.run")}</button>
          </>
        )}

        {importMsgs.length > 0 && (
          <div className="mt-4 border-t border-slate-800 pt-3">
            <SubHead className="mb-1">{t("import.result")}</SubHead>
            <ul className="space-y-0.5">
              {importMsgs.map((m, i) => (
                <li key={i} className={`text-xs font-mono ${m.level === "ok" ? "text-emerald-400" : m.level === "warn" ? "text-amber-400" : m.level === "err" ? "text-rose-400" : "text-slate-500"}`}>{m.text}</li>
              ))}
            </ul>
          </div>
        )}
    </Dialog>
  );
}
