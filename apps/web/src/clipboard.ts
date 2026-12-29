import { useRef, useState } from 'react';

/** Copy text. navigator.clipboard only exists on HTTPS and localhost, so on plain HTTP fall back to execCommand. */
async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard) { await navigator.clipboard.writeText(text); return true; }
  } catch { /* fall through to the old way */ }
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.cssText = "position:fixed;opacity:0";
  document.body.appendChild(area);
  area.select();
  try { return document.execCommand("copy"); }
  catch { return false; }
  finally { area.remove(); }
}

/** Copy with a short confirmation: `copied` names what was copied last, for 1.5 seconds. If copying is not possible the text stays selectable. */
export function useCopied() {
  const [copied, setCopied] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const copy = async (text: string, which = "copied") => {
    clearTimeout(timer.current);
    if (!(await copyText(text))) { setCopied(""); return; }
    setCopied(which);
    timer.current = setTimeout(() => setCopied(""), 1500);
  };
  return { copied, copy };
}
