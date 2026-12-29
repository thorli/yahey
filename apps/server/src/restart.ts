import { ConnectorError } from './connectors/local';
import { INSPECT_TIMEOUT, parseInspect } from './homepage-info';
import type { HomepageInfo } from './homepage-info';

const TIMEOUT = 60_000; // Docker itself waits up to 10 s for a container to stop

/** One request to the Docker socket proxy (HPE_DOCKER_PROXY). The socket itself is never given to YAHEY!. */
async function ask(url: string, method: 'GET' | 'POST', timeout: number): Promise<Response> {
  try { return await fetch(url, { method, redirect: 'error', signal: AbortSignal.timeout(timeout) }); }
  catch (e) {
    if ((e as Error).name === 'TimeoutError') throw new ConnectorError('CONNECT', 'Docker did not answer in time');
    const cause = (e as Error).cause as NodeJS.ErrnoException | undefined; // fetch itself only says "fetch failed"
    throw new ConnectorError('CONNECT', `The Docker proxy cannot be reached (HPE_DOCKER_PROXY): ${cause?.code ?? cause?.message ?? (e as Error).message}`);
  }
}

/** What a refusal means. A proxy says 403 or 405 for what it does not allow. */
function refused(status: number, name: string, what: string): ConnectorError {
  if (status === 404) return new ConnectorError('NOT_FOUND', `There is no container named ${name}`);
  if (status === 403 || status === 405) return new ConnectorError('FORBIDDEN', `The Docker proxy does not allow ${what}`);
  return new ConnectorError('IO', `Docker answered with status ${status}`);
}

export async function restartByProxy(proxy: string, name: string): Promise<void> {
  const res = await ask(`${proxy}/containers/${name}/restart`, 'POST', TIMEOUT);
  await res.body?.cancel();
  if (!res.ok) throw refused(res.status, name, `restarting ${name} (SP_ALLOW_POST, or ALLOW_RESTARTS and POST)`);
}

export async function inspectByProxy(proxy: string, name: string): Promise<HomepageInfo> {
  const res = await ask(`${proxy}/containers/${name}/json`, 'GET', INSPECT_TIMEOUT);
  if (res.ok) return parseInspect(await res.text());
  await res.body?.cancel();
  throw refused(res.status, name, `reading the details of ${name} (SP_ALLOW_GET)`);
}
