import { Check, Copy } from "lucide-react";
import { useCopied } from "./clipboard";
import { t } from "./static-t";
import { Button } from "./ui";

/** Text to copy into a file or a terminal */
export function CopyBox({ text }: { text: string }) {
  const { copied, copy } = useCopied();
  return (
    <div className="mt-1 flex flex-col items-start gap-2 rounded-md border border-line-soft bg-sunken p-3 sm:flex-row">
      <code className="min-w-0 flex-1 whitespace-pre-wrap font-mono text-xs text-fg [overflow-wrap:anywhere]">{text}</code>
      <Button size="sm" className="shrink-0" onClick={() => copy(text)}>{copied ? <><Check size={14} />{t("wizard.key.copied")}</> : <><Copy size={14} />{t("wizard.key.copy")}</>}</Button>
    </div>
  );
}
