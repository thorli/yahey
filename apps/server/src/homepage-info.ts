import { posix } from 'node:path';
import type { ImageKind } from '@hpe/core';
import { ConnectorError } from './connectors/local';

/** What YAHEY! needs to know about homepage's container */
export interface HomepageInfo {
  /** Version label of the image: "v2.11.0", "main" …, '' = none */
  version: string;
  state: 'ready' | 'starting' | 'down';
  startedAt: string;
  /** Folder on the Docker host that homepage serves as /icons and /images, '' = nothing is mounted there */
  mounts: Record<ImageKind, string>;
}

interface Inspected {
  Config?: { Labels?: Record<string, string> | null };
  State: { Running: boolean; Restarting?: boolean; StartedAt: string; Health?: { Status?: string } | null };
  Mounts?: Array<{ Source?: string; Destination: string }>;
}

export const INSPECT_TIMEOUT = 5_000; // an upload waits for the answer
const VERSION_LABEL = 'org.opencontainers.image.version';

/** The parts of `docker inspect` that parseInspect reads, for --format. Without the environment and the other labels: people keep passwords there. */
export const INSPECT_FORMAT = `{"Config":{"Labels":{"${VERSION_LABEL}":{{json (index .Config.Labels "${VERSION_LABEL}")}}}},"State":{{json .State}},"Mounts":{{json .Mounts}}}`;

/**
 * Docker's answer about a container. Through the proxy it also holds the container's environment:
 * only the fields of HomepageInfo may leave this function, and an error must not quote the text.
 */
export function parseInspect(text: string): HomepageInfo {
  try {
    const c = JSON.parse(text) as Inspected;
    const { Running, Restarting, StartedAt, Health } = c.State;
    const health = Health?.Status ?? 'none';
    const folder = (kind: ImageKind) => {
      const target = `/app/public/${kind}`;
      const m = (c.Mounts ?? []).filter((x) => target === x.Destination || target.startsWith(`${x.Destination}/`)).sort((a, b) => b.Destination.length - a.Destination.length)[0];
      return m ? posix.join((m.Source ?? '').replaceAll('\\', '/') || '/', target.slice(m.Destination.length)) : '';
    };
    return {
      version: String(c.Config?.Labels?.[VERSION_LABEL] ?? ''),
      state: !Running || Restarting || health === 'unhealthy' ? 'down' : health === 'starting' ? 'starting' : 'ready',
      startedAt: String(StartedAt),
      mounts: { icons: folder('icons'), images: folder('images') },
    };
  } catch { throw new ConnectorError('IO', 'Docker sent an answer that cannot be read'); }
}

/**
 * Whether two paths can be the same folder. YAHEY! may know its own only without the start (/volume1 on a NAS) or with
 * another one (btrfs: /@home/…), so only the last two parts count.
 */
export function maySameFolder(a: string, b: string): boolean {
  const [x, y] = [a, b].map((p) => p.split('/').filter(Boolean).slice(-2).reverse());
  return x.every((part, i) => y[i] === undefined || part === y[i]);
}
