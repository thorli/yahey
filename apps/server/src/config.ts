import path from 'node:path';
import { LOG_LEVELS, isLogLevel } from './log';
import type { LogLevel } from './log';

export interface ServerConfig {
  host: string;
  port: number;
  /** Folder for users, settings, draft and backups */
  dataDir: string;
  /** preset config folder (local connection), e.g. /config in the container */
  configDir: string | null;
  /** Areas in which the folder picker may search */
  browseRoots: string[];
  /** built UI */
  webDir: string | null;
  /** Trust addresses and protocol from X-Forwarded-* (only enable behind your own reverse proxy) */
  trustProxy: boolean;
  /** development only: API without login. main.ts refuses it on any address but the local one. */
  devNoAuth: boolean;
  /** Developer mode: the UI offers debug displays (Alt+Shift+D toggles them), e.g. the raw generator output. */
  debug: boolean;
  /** How much the log says */
  logLevel: LogLevel;
  /** Address of a Docker socket proxy that may restart homepage (local connection), null = no restart */
  dockerProxy?: string | null;
  /** HPE_SETUP_CODE=1: creating the account needs a one-time code from the server log */
  askSetupCode?: boolean;
  /** That code: main.ts prints it to the log while no account exists; /api/setup requires it. Not set in tests. */
  setupCode?: string;
}

const list = (v: string | undefined) => (v ? v.split(',').map((s) => s.trim()).filter(Boolean) : []);

export function serverConfigFromEnv(env: NodeJS.ProcessEnv = process.env, cwd: string = process.cwd()): ServerConfig {
  const abs = (p: string) => path.resolve(cwd, p);
  const port = Number(env.HPE_PORT ?? 8085);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error(`Invalid HPE_PORT: ${env.HPE_PORT}`);
  const logLevel = env.HPE_LOG_LEVEL?.trim().toLowerCase() || 'info';
  if (!isLogLevel(logLevel)) throw new Error(`Invalid HPE_LOG_LEVEL: ${env.HPE_LOG_LEVEL}. Allowed: ${LOG_LEVELS.join(', ')}`);
  const configDir = env.HPE_CONFIG_DIR ? abs(env.HPE_CONFIG_DIR) : null;
  const dockerProxy = env.HPE_DOCKER_PROXY?.trim().replace(/^tcp:/, 'http:').replace(/\/+$/, '') || null;
  if (dockerProxy && !/^https?:\/\/[^\s/]+$/.test(dockerProxy)) throw new Error(`Invalid HPE_DOCKER_PROXY: ${env.HPE_DOCKER_PROXY}. Expected an address such as http://docker-proxy:2375`);
  const browse = list(env.HPE_BROWSE_ROOTS).map(abs);
  return {
    host: env.HPE_HOST ?? '127.0.0.1',
    port,
    dataDir: abs(env.HPE_DATA_DIR ?? './data'),
    configDir,
    browseRoots: browse.length ? browse : configDir ? [configDir] : [],
    webDir: env.HPE_WEB_DIR ? abs(env.HPE_WEB_DIR) : null,
    trustProxy: env.HPE_TRUST_PROXY === '1',
    devNoAuth: env.HPE_DEV_NOAUTH === '1',
    debug: env.HPE_DEBUG === '1',
    logLevel,
    dockerProxy,
    askSetupCode: env.HPE_SETUP_CODE === '1',
  };
}
