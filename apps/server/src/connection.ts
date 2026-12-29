import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { ConfigStore } from '@hpe/core';
import type { ServerConfig } from './config';
import { ConnectorError, LocalStore } from './connectors/local';
import { SshStore } from './connectors/ssh';
import type { HomepageInfo } from './homepage-info';
import { inspectByProxy, restartByProxy } from './restart';
import { isInside } from './fsutil';
import type { KeyStore } from './keys';
import { SILENT } from './log';
import type { Logger } from './log';
import { ValidationError } from './settings';
import type { Connection, ImageDirs, SettingsStore } from './settings';

const closeStore = (s: ConfigStore | null) => { s?.close?.(); };

/** Holds the active connection to the config folder and builds connections from settings. */
export class ConnectionManager {
  private active: ConfigStore | null = null;
  /** Last answer of the active connection: '' = reachable, otherwise what failed, null = not asked yet */
  private failure: string | null = null;

  constructor(private readonly cfg: ServerConfig, readonly settings: SettingsStore, readonly keys: KeyStore, private readonly log: Logger = SILENT) {}

  async init(): Promise<void> {
    const s = await this.settings.load();
    const broken = (e: unknown) => this.log.error(`saved connection cannot be used: ${(e as Error).message}`);
    if (this.settings.connectionError) broken(this.settings.connectionError);
    for (const p of this.settings.problems) this.log.warn(`saved setting is not valid, the default applies: ${p}`);
    if (s.connection) {
      try { this.active = await this.build(s.connection); } catch (e) { this.active = null; broken(e); }
    } else if (this.cfg.configDir) {
      // Default from the environment (e.g. /config in the container) until something else is chosen in the wizard
      this.active = new LocalStore(this.cfg.configDir, this.cfg.browseRoots, this.log);
    }
  }

  store(): ConfigStore | null { return this.active; }

  /** Result of asking `store` whether it answers. The page asks all the time, so only a change is logged. */
  reached(store: ConfigStore, error: Error | null): void {
    if (store !== this.active) return; // an answer from before the switch
    const code = !error ? '' : error instanceof ConnectorError ? error.code : 'IO';
    const before = this.failure;
    this.failure = code;
    if (code === before) return;
    if (code === 'HOSTKEY') this.log.error(error!.message);
    else if (error) this.log.warn(`config folder unreachable: ${error.message}`);
    else if (before) this.log.info('config folder reachable again');
  }

  /** The valid connection: the saved one or the one from the environment */
  effective(): (Connection & { fromEnvironment?: boolean }) | null {
    const s = this.settings.get();
    if (s.connection) return s.connection;
    return this.cfg.configDir ? { type: 'local', dir: this.cfg.configDir, fromEnvironment: true } : null;
  }

  /** Builds a connection without activating it (for testing and the folder picker). The caller closes it with `dispose` afterwards. */
  async build(conn: Connection): Promise<ConfigStore> {
    if (conn.type === 'local') {
      if (!this.cfg.browseRoots.length) throw new ValidationError('type', 'Local folders are not enabled on this server (HPE_BROWSE_ROOTS)');
      const dir = path.resolve(conn.dir);
      let real = dir;
      try { real = await fs.realpath(dir); } catch { /* a missing folder is reported by the test */ }
      const roots = await Promise.all(this.cfg.browseRoots.map(async (r) => { try { return await fs.realpath(r); } catch { return path.resolve(r); } }));
      if (!roots.some((r) => isInside(r, real))) throw new ValidationError('dir', 'The folder is outside the allowed areas');
      return new LocalStore(real, this.cfg.browseRoots, this.log);
    }
    if (!conn.hostKey) throw new ValidationError('hostKey', 'The host fingerprint must be confirmed');
    const privateKey = await this.keys.privateKey();
    if (!privateKey) throw new ValidationError('key', 'No SSH key has been created yet');
    return new SshStore({ host: conn.host, port: conn.port, username: conn.username, privateKey, hostKey: conn.hostKey, dir: conn.dir }, undefined, undefined, this.log);
  }

  /** homepage can be restarted: its container is named, and there is a way to Docker */
  canRestart(): boolean { return !!this.settings.get().container && (this.active instanceof SshStore || (!!this.active && !!this.cfg.dockerProxy)); }

  async restartHomepage(): Promise<void> {
    if (!this.canRestart()) throw new ConnectorError('NOT_FOUND', 'Restarting homepage is not set up');
    const { container } = this.settings.get();
    if (this.active instanceof SshStore) await this.active.restartContainer(container);
    else await restartByProxy(this.cfg.dockerProxy!, container);
  }

  /** What Docker says about homepage's container, null = nobody to ask or no answer. Never fails: everything works without it. */
  async homepage(): Promise<HomepageInfo | null> {
    if (!this.canRestart()) return null;
    const { container } = this.settings.get();
    try { return await (this.active instanceof SshStore ? this.active.inspectContainer(container) : inspectByProxy(this.cfg.dockerProxy!, container)); }
    catch (e) { this.log.debug(`state of homepage unknown: ${(e as Error).message}`); return null; }
  }

  dispose(store: ConfigStore): void { if (store !== this.active) closeStore(store); }

  /** Save and activate the connection. */
  async apply(conn: Connection, extra: { keep?: number; setupComplete?: boolean; dashboardUrl?: string; imageDirs?: ImageDirs; container?: string; restartNeeded?: boolean; homepageStart?: string } = {}): Promise<void> {
    const next = await this.build(conn);
    const { keep, ...rest } = extra;
    try { await this.settings.save({ ...rest, connection: conn, backups: keep === undefined ? undefined : { keep } }); }
    catch (e) { closeStore(next); throw e; } // not saved, not switched
    const old = this.active;
    this.active = next;
    this.failure = null;
    this.log.info(`connection set to ${conn.type === 'ssh' ? `${conn.username}@${conn.host}:${conn.port} ` : ''}${conn.dir}`);
    if (old && old !== next) closeStore(old);
  }

  close(): void { closeStore(this.active); this.active = null; }
}
