/* Parser for the .lang format: key = value, # or ; as comment, @ for metadata. */
export function parseLang(text: string): { meta: Record<string, string>; strings: Record<string, string> } {
  const strings: Record<string, string> = {}; const meta: Record<string, string> = {};
  let hits = 0;
  text.split(/\r?\n/).forEach((raw) => {
    const line = raw.trim();
    if (!line || line.startsWith("#") || line.startsWith(";")) return;
    const i = line.indexOf("=");
    if (i === -1) return;
    const key = line.slice(0, i).trim();
    const value = line.slice(i + 1).trim();
    if (!key) return;
    hits++;
    if (key.startsWith("@")) meta[key.slice(1)] = value;
    else if (value !== "") strings[key] = value;
  });
  if (!hits) throw new Error("no assignments");
  return { meta, strings };
}
