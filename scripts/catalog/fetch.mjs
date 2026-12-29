// Fetches docs and source code from gethomepage/homepage (GitHub) and stores them under .cache/homepage/<sha>/.
import fs from 'node:fs';
import path from 'node:path';

const OWNER = 'gethomepage/homepage';
const API = `https://api.github.com/repos/${OWNER}`;
const RAW = `https://raw.githubusercontent.com/${OWNER}/`;
const headers = {
  'User-Agent': 'yahey-catalog-tool',
  Accept: 'application/vnd.github+json',
  ...(process.env.GITHUB_TOKEN ? { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {}),
};

async function getJson(url) {
  const r = await fetch(url, { headers, signal: AbortSignal.timeout(60000) });
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}${r.status === 403 ? ' (GitHub-Limit erreicht, später erneut versuchen oder GITHUB_TOKEN setzen)' : ''}`);
  return r.json();
}

/** ref: "latest" (newest release), a tag like v2.5.0, a branch like main or dev. */
export async function resolveRef(ref, cacheRoot, offline) {
  const refsFile = path.join(cacheRoot, 'refs.json');
  const known = fs.existsSync(refsFile) ? JSON.parse(fs.readFileSync(refsFile, 'utf8')) : {};
  if (offline) {
    const hit = known[ref] || Object.values(known).find((k) => k.name === ref);
    if (!hit) throw new Error(`Offline: "${ref}" ist nicht im Zwischenspeicher (${Object.keys(known).join(', ') || 'leer'}).`);
    return hit;
  }
  let name = ref, kind = 'ref';
  if (ref === 'latest') { const rel = await getJson(`${API}/releases/latest`); name = rel.tag_name; kind = 'release'; }
  else if (/^v?\d/.test(ref)) kind = 'tag';
  else kind = 'branch';
  const c = await getJson(`${API}/commits/${encodeURIComponent(name)}`);
  const info = { name, kind, sha: c.sha, date: c.commit.committer.date };
  fs.mkdirSync(cacheRoot, { recursive: true });
  known[ref] = info; known[name] = info;
  fs.writeFileSync(refsFile, JSON.stringify(known, null, 2));
  return info;
}

const WANTED = [
  /^docs\/widgets\/services\/[^/]+\.md$/,
  /^docs\/widgets\/info\/[^/]+\.md$/,
  /^src\/widgets\/widgets\.js$/,
  /^src\/widgets\/(?!.*\.test\.)[^/]+\/[^/]+\.jsx?$/,
  /^src\/utils\/config\/service-helpers\.js$/,
  /^src\/components\/widgets\/(?!.*\.test\.)[^/]+\/[^/]+\.jsx$/,
  /^src\/components\/widgets\/widget\.jsx$/,
  /^src\/components\/services\/widget\/container\.jsx$/,
];

/** Loads all required files of this state and returns { path: text }. */
export async function loadFiles(info, cacheRoot, offline, log = () => {}) {
  const dir = path.join(cacheRoot, info.sha);
  const treeFile = path.join(dir, 'tree3.json'); // a new name whenever WANTED grows: the file holds the filtered list
  fs.mkdirSync(dir, { recursive: true });
  let paths;
  if (fs.existsSync(treeFile)) paths = JSON.parse(fs.readFileSync(treeFile, 'utf8'));
  else {
    if (offline) throw new Error('Offline: Dateiliste fehlt im Zwischenspeicher.');
    const t = await getJson(`${API}/git/trees/${info.sha}?recursive=1`);
    if (t.truncated) throw new Error('GitHub hat die Dateiliste gekürzt.');
    paths = t.tree.filter((x) => x.type === 'blob' && WANTED.some((re) => re.test(x.path))).map((x) => x.path);
    fs.writeFileSync(treeFile, JSON.stringify(paths));
  }
  const files = {};
  let todo = 0;
  const localName = (p) => path.join(dir, p.replace(/\//g, '__'));
  const queue = paths.filter((p) => { if (fs.existsSync(localName(p))) return false; todo++; return true; });
  if (offline && queue.length) throw new Error(`Offline: ${queue.length} Dateien fehlen im Zwischenspeicher.`);
  if (todo) log(`Lade ${todo} Dateien von GitHub …`);
  let next = 0;
  const worker = async () => {
    while (next < queue.length) {
      const p = queue[next++];
      let ok = false; let why = '';
      for (let i = 0; i < 3 && !ok; i++) {
        try {
          const r = await fetch(`${RAW}${info.sha}/${p}`, { signal: AbortSignal.timeout(30000) });
          if (r.ok) { fs.writeFileSync(localName(p), await r.text()); ok = true; } else why = `HTTP ${r.status}`;
        } catch (e) { why = e.cause?.code ?? e.message; }
      }
      if (!ok) throw new Error(`Konnte ${p} nicht laden: ${why}`);
    }
  };
  await Promise.all(Array.from({ length: 8 }, worker));
  for (const p of paths) { const f = localName(p); if (fs.existsSync(f)) files[p] = fs.readFileSync(f, 'utf8'); }
  return files;
}
