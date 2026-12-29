import http from 'node:http';
import https from 'node:https';

/** Only the status counts: nothing of the answer is read, redirects are not followed, certificates of a home network are often self-signed. */
function status(url: URL, method: 'HEAD' | 'GET', timeoutMs: number): Promise<number | 'down'> {
  return new Promise((resolve) => {
    const req = (url.protocol === 'https:' ? https : http).request(url, { method, rejectUnauthorized: false, agent: false, signal: AbortSignal.timeout(timeoutMs) }, (res) => {
      resolve(res.statusCode ?? 'down');
      res.destroy();
    });
    req.on('error', () => resolve('down'));
    req.end();
  });
}

/** What is wrong with an address: no answer, or the status that says the page or the service behind a proxy is missing. null = fine */
export async function linkProblem(address: string, timeoutMs = 5000): Promise<number | 'down' | null> {
  const url = new URL(address);
  url.username = ''; url.password = ''; // never sent; a page that then asks for a sign-in counts as fine
  const bad = (s: number | 'down') => s === 'down' || s === 404 || s === 410 || s >= 500;
  const head = await status(url, 'HEAD', timeoutMs);
  if (!bad(head)) return null;
  const get = await status(url, 'GET', timeoutMs); // some servers do not know HEAD
  return bad(get) ? get : null;
}
