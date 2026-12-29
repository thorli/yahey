import { randomBytes } from 'node:crypto';
import { buildApp } from './app';
import { serverConfigFromEnv } from './config';
import { AuthService } from './auth/auth-service';
import { ConnectionManager } from './connection';
import { KeyStore } from './keys';
import { Log, formatLine } from './log';
import { SettingsStore } from './settings';
import { DataStore } from './data-store';

const cfg = serverConfigFromEnv();
const log = new Log((line) => console.log(line), cfg.logLevel);
const data = new DataStore(cfg.dataDir);
try { await data.init(); } catch (e) {
  const who = `${process.getuid?.() ?? '?'}:${process.getgid?.() ?? '?'}`;
  console.error(`YAHEY! cannot write its data folder ${cfg.dataDir} (${(e as NodeJS.ErrnoException).code ?? e}). It runs as user ${who}; `
    + `give the folder to that user on the host:  sudo chown -R ${who} <your data folder>`);
  process.exit(1);
}

const auth = new AuthService(data, { log: log.part('auth') });
await auth.init();

if (auth.needsSetup() && cfg.askSetupCode && !cfg.devNoAuth) cfg.setupCode = randomBytes(8).toString('hex');

const connections = new ConnectionManager(cfg, new SettingsStore(data), new KeyStore(data), log.part('connection'));
await connections.init();
const app = await buildApp({ cfg, data, auth, connections, log });

if (cfg.devNoAuth && !['127.0.0.1', '::1', 'localhost'].includes(cfg.host)) {
  console.error('HPE_DEV_NOAUTH=1 opens the API without sign-in and is refused on HPE_HOST=' + cfg.host + '. It only works on 127.0.0.1.');
  process.exit(1);
}
if (cfg.devNoAuth) app.log.warn('HPE_DEV_NOAUTH=1: the API is open without sign-in. For development only!');
// past the log level: without the code nobody can create the account
if (cfg.setupCode) console.log(formatLine('warn', 'server', `No account yet. Open the page and enter the setup code ${cfg.setupCode} to create it.`));
else if (auth.needsSetup() && !cfg.devNoAuth) app.log.warn('No account yet. Whoever opens the page first creates it. Set HPE_SETUP_CODE=1 to ask for a code from this log instead.');
if (cfg.host !== '127.0.0.1' && !cfg.trustProxy) app.log.info('Note: set HPE_TRUST_PROXY=1 if a reverse proxy sits in front (for HTTPS detection and client addresses).');

for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, () => { connections.close(); auth.sessions.flush().catch((e: Error) => log.part('auth').warn(`sessions could not be saved: ${e.message}`)).finally(() => app.close().finally(() => process.exit(0))); });
}
await app.listen({ host: cfg.host, port: cfg.port });
