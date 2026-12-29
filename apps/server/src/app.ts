import { timingSafeEqual } from 'node:crypto';
import { existsSync, promises as fs } from 'node:fs';
import path from 'node:path';
import Fastify, { LogController } from 'fastify';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import fastifyCookie from '@fastify/cookie';
import fastifyStatic from '@fastify/static';
import { CONFIG_FILES, IMAGE_KINDS, imageDirsFor, isImageName, placeOf } from '@hpe/core';
import type { ConfigStore, ConnectionTestResult, ImageKind, OwnTemplate } from '@hpe/core';
import type { ConnectionManager } from './connection';
import { SshStore, probeHostKey } from './connectors/ssh';
import { publicKeyFingerprint } from './keys';
import { parseHomepageLog } from './homepage-log';
import { LOG_KEEP, Log } from './log';
import { linkProblem } from './links';
import { ValidationError, parseConnection, parseContainer, parseDashboardUrl, parseImageDirs, parseKeep, parseLogChoice } from './settings';
import type { Connection, ImageDirs } from './settings';
import { AuthError } from './auth/auth-service';
import type { AuthService, Login } from './auth/auth-service';
import type { SessionRecord } from './auth/sessions';
import type { ServerConfig } from './config';
import { ConnectorError, LocalStore } from './connectors/local';
import { hostPath } from './mounts';
import { maySameFolder } from './homepage-info';
import type { HomepageInfo } from './homepage-info';
import type { DataStore } from './data-store';
import { BackupDamaged, BackupLimit, BackupStore } from './backups';
import { DraftConflict, DraftStore } from './draft';
import { TemplateError, TemplateStore } from './templates';
import { BackupNotFound, PublishConflict, PublishFailure, PublishInputError, PublishService } from './publish';
import { CatalogError, CatalogUpdater } from './catalog-update';
import type { FetchLike } from './catalog-update';
import { ReleaseCheck } from './release-check';
import { MAX_IMAGE, matchesType, mimeOf } from './images';

const VERSION = '1.0.0';

declare module 'fastify' {
  interface FastifyRequest { session: SessionRecord | null }
}

export interface AppOptions {
  cfg: ServerConfig;
  data: DataStore;
  auth: AuthService;
  /** Connection to the config folder including settings and keys */
  connections: ConnectionManager;
  /** Where the log goes; without it nothing is logged (tests) */
  log?: Log;
  /** Outgoing requests of the catalog update and the release check (tests pass their own) */
  fetch?: FetchLike;
}

const CONNECTOR_STATUS: Record<ConnectorError['code'], number> = { FORBIDDEN: 403, NOT_FOUND: 404, BAD_NAME: 400, IO: 500, CONNECT: 502, AUTH: 502, HOSTKEY: 502 };

/* Scripts only from our own origin. Styles may be inline (React and Radix set style attributes and elements).
   Pictures: our own, data: and any http(s) address, because icons and backgrounds may come from anywhere.
   Connections: only to the server and to jsDelivr (icon lists). */
const CSP = [
  "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data: https: http:",
  "font-src 'self' data:", "connect-src 'self' https://cdn.jsdelivr.net", "object-src 'none'", "base-uri 'none'",
  "form-action 'self'", "frame-ancestors 'none'",
].join('; ');

const COOKIE = 'hpe_session';
const COOKIE_SECURE = '__Host-hpe_session';
const COOKIE_MAX_AGE = 14 * 24 * 3600;
const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

const credentialsSchema = {
  type: 'object', additionalProperties: false, required: ['username', 'password'],
  properties: { username: { type: 'string', minLength: 1, maxLength: 64 }, password: { type: 'string', minLength: 1, maxLength: 512 } },
} as const;
const setupSchema = { ...credentialsSchema, properties: { ...credentialsSchema.properties, setupCode: { type: 'string', maxLength: 64 } } } as const;
const sameText = (a: string, b: string) => { const x = Buffer.from(a); const y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };
const accountSchema = {
  type: 'object', additionalProperties: false, required: ['currentPassword'],
  properties: {
    currentPassword: { type: 'string', minLength: 1, maxLength: 512 },
    newUsername: { type: 'string', minLength: 1, maxLength: 64 },
    newPassword: { type: 'string', maxLength: 512 },
  },
} as const;

/** The log page asks every few seconds: its own requests would fill the log it shows */
const fromLogPage = (req: FastifyRequest) => req.method === 'GET' && /^\/api\/log(\/|$)/.test(req.url);

/** One line per request and only for debugging: a page load alone makes about 20. What matters is logged by the parts themselves. */
class RequestLog extends LogController {
  override incomingRequest() { /* the line at the end says it all */ }
  override requestCompleted(error: Error | null | undefined, req: FastifyRequest, reply: FastifyReply) {
    if (!error && fromLogPage(req)) return;
    const line = `${req.method} ${req.url} ${reply.statusCode} from ${req.ip}, ${Math.round(reply.elapsedTime)} ms`;
    if (error) reply.log.error({ err: error }, line); else reply.log.debug(line);
  }
  override streamError(error: Error & { code?: string }, req: FastifyRequest, reply: FastifyReply) {
    if (error.code === 'ERR_STREAM_PREMATURE_CLOSE') reply.log.debug(`${req.method} ${req.url} aborted by the browser`);
    else super.streamError(error, req, reply);
  }
}

export async function buildApp(opts: AppOptions): Promise<FastifyInstance> {
  const { cfg, auth, connections } = opts;
  const log = opts.log ?? new Log(() => {});
  log.choose(connections.settings.get().log);
  const authLog = log.part('auth'); const publishLog = log.part('publish'); const connLog = log.part('connection'); const catalogLog = log.part('catalog');
  // Reject unknown fields in requests instead of silently stripping them
  const app = Fastify({ loggerInstance: log.forFastify('server'), childLoggerFactory: () => log.forFastify('http'), logController: new RequestLog(), bodyLimit: 2 * 1024 * 1024, routerOptions: { maxParamLength: 2000 }, /* encoded file names */ trustProxy: cfg.trustProxy ? (_address, hop) => hop === 0 : false /* only the nearest proxy: what stands further left in X-Forwarded-For comes from the visitor */, ajv: { customOptions: { removeAdditional: false, coerceTypes: false, allowUnionTypes: true } } });

  const drafts = new DraftStore(opts.data);
  const templates = new TemplateStore(opts.data);
  const backups = new BackupStore(opts.data, publishLog);
  const publisher = new PublishService(backups, publishLog);
  const catalog = new CatalogUpdater(opts.data, opts.fetch, catalogLog);
  const release = new ReleaseCheck(opts.data, opts.fetch, log.part('server'));

  /** Errors a part has already logged: the error handler must not add a second line */
  const logged = new WeakSet<object>();
  /** Says in the log why publishing, restoring or a backup failed */
  const publishing = async <T>(what: string, run: Promise<T>): Promise<T> => {
    try { return await run; } catch (e) {
      if (e instanceof PublishConflict) publishLog.warn(`${what} stopped, changed outside the editor: ${e.files.join(', ')}`);
      else if (e instanceof PublishFailure) publishLog.error(`${what} failed at ${e.file}: ${e.message}. ${e.rolledBack ? 'Everything was put back' : 'NOT everything could be put back, check the files'}`);
      else if (e instanceof ConnectorError) { publishLog.error(`${what} failed: ${e.message}`); logged.add(e); }
      else if (!(e instanceof PublishInputError || e instanceof BackupNotFound || e instanceof BackupDamaged || e instanceof BackupLimit || (e as { statusCode?: number }).statusCode)) { publishLog.error({ err: e }, `${what} failed`); logged.add(e as object); }
      throw e;
    }
  };
  const oldBackups = (ids: string[]) => (ids.length ? `, old backups deleted: ${ids.length}` : '');
  // the files are written: a draft that stays must not turn that into an error
  const clearDraft = () => drafts.clear().catch((e: Error) => publishLog.warn(`draft could not be deleted: ${e.message}`));
  const catalogFailed = (e: CatalogError) => { if (e.code !== 'no-preview' && e.code !== 'unknown') catalogLog.warn(e.message); };

  await app.register(fastifyCookie);
  app.decorateRequest('session', null);

  /* ---- Headers for all responses ---- */
  app.addHook('onSend', async (req, reply) => {
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('Referrer-Policy', 'no-referrer');
    reply.header('X-Frame-Options', 'DENY');
    if (!reply.hasHeader('Content-Security-Policy')) reply.header('Content-Security-Policy', CSP);
    reply.header('Cross-Origin-Opener-Policy', 'same-origin');
    reply.header('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    if (req.url.startsWith('/api/') && !reply.hasHeader('Cache-Control')) reply.header('Cache-Control', 'no-store');
  });

  const foreign = (req: FastifyRequest, reply: FastifyReply) => {
    authLog.warn(`request from a foreign site refused: ${req.method} ${req.url} from ${req.ip}`);
    return reply.code(403).send({ error: 'forbidden', message: 'Request from a foreign origin' });
  };

  /* ---- Prepare the request: check the origin, read the session from the cookie ---- */
  app.addHook('onRequest', async (req, reply) => {
    if (MUTATING.has(req.method)) {
      // Browsers report where a request comes from. Foreign sites must not change anything.
      const site = req.headers['sec-fetch-site'];
      if (site === 'cross-site' || site === 'same-site') return foreign(req, reply);
      const origin = req.headers.origin;
      /* the browser itself says that it is the same page: then a proxy that passes on another Host does no harm */
      if (origin && site !== 'same-origin') {
        const host = (req.headers['x-forwarded-host'] && cfg.trustProxy ? String(req.headers['x-forwarded-host']).split(',')[0].trim() : req.headers.host) ?? '';
        let originHost = '';
        try { originHost = new URL(origin).host; } catch { /* invalid */ }
        if (originHost !== host) return foreign(req, reply);
      }
    }
    const token = req.cookies[COOKIE_SECURE] ?? req.cookies[COOKIE];
    const s = auth.sessions.get(token);
    req.session = s && auth.userById(s.userId) ? s : null; // a session whose account no longer exists is none
  });

  const setSessionCookie = (req: FastifyRequest, reply: FastifyReply, login: Login) => {
    const secure = req.protocol === 'https';
    const other = secure ? COOKIE : COOKIE_SECURE;
    if (req.cookies[other]) reply.clearCookie(other, { path: '/', secure: !secure }); // clean up the cookie with the other spelling
    reply.setCookie(secure ? COOKIE_SECURE : COOKIE, login.token, { path: '/', httpOnly: true, sameSite: 'strict', secure, maxAge: COOKIE_MAX_AGE });
  };
  const clearSessionCookie = (reply: FastifyReply) => {
    reply.clearCookie(COOKIE, { path: '/' });
    reply.clearCookie(COOKIE_SECURE, { path: '/', secure: true }); // without Secure, browsers ignore everything about a __Host- cookie
  };
  const stateOf = (session: SessionRecord | null) => {
    const base = { version: VERSION, setupRequired: auth.needsSetup(), setupCodeRequired: auth.needsSetup() && !!cfg.setupCode, debug: cfg.debug };
    if (cfg.devNoAuth) return { ...base, authenticated: true, user: { id: 'dev', name: 'dev' }, csrf: '' };
    const user = session ? auth.userById(session.userId) : null;
    return session && user ? { ...base, authenticated: true, user, csrf: session.csrf } : { ...base, authenticated: false };
  };

  app.setErrorHandler((err: Error & { statusCode?: number }, req, reply) => {
    if (err instanceof TemplateError) return reply.code(err.code === 'not-found' ? 404 : 409).send({ error: err.code, message: err.message });
    if (err instanceof AuthError) {
      // never the name that was typed: now and then it is the password
      if (err.code === 'locked') authLog.warn(`too many attempts, blocked for ${err.retryAfterSec ?? 60} s: ${req.ip}`);
      if (err.code === 'invalid-credentials') authLog.warn(`wrong name or password from ${req.ip}`);
      if (err.code === 'locked') return reply.header('Retry-After', String(err.retryAfterSec ?? 60)).code(429).send({ error: 'too-many-attempts', message: err.message, retryAfter: err.retryAfterSec });
      if (err.code === 'invalid-credentials') return reply.code(401).send({ error: err.code, message: err.message });
      if (err.code === 'setup-done') return reply.code(404).send({ error: 'not-found' });
      return reply.code(400).send({ error: err.code, message: err.message });
    }
    if (err instanceof ValidationError) return reply.code(400).send({ error: 'validation', field: err.field, message: err.message });
    if (err instanceof DraftConflict) return reply.code(409).send({ error: 'draft-conflict', message: err.message });
    if (err instanceof PublishConflict) return reply.code(409).send({ error: 'conflict', message: err.message, files: err.files });
    if (err instanceof PublishFailure) return reply.code(500).send({ error: 'publish-failed', message: err.message, file: err.file, rolledBack: err.rolledBack });
    if (err instanceof BackupLimit) return reply.code(409).send({ error: 'backup-limit', message: err.message });
    if (err instanceof BackupDamaged) { publishLog.warn(err.message); return reply.code(409).send({ error: 'backup-damaged', message: err.message }); }
    if (err instanceof BackupNotFound) return reply.code(404).send({ error: 'not-found', message: err.message });
    if (err instanceof PublishInputError) return reply.code(400).send({ error: 'validation', message: err.message, file: err.file, problem: err.problem });
    if (err instanceof CatalogError) catalogFailed(err);
    if (err instanceof CatalogError) return reply.code(err.code === 'no-preview' ? 409 : err.code === 'unknown' ? 404 : 502).send({ error: `catalog-${err.code}`, message: err.message, failed: err.failed, total: err.total });
    if (err instanceof ConnectorError && !logged.has(err) && !fromLogPage(req)) connLog.debug(`${req.method} ${req.url}: ${err.message}`);
    if (err instanceof ConnectorError) return reply.code(CONNECTOR_STATUS[err.code]).send({ error: err.code.toLowerCase(), message: err.message });
    const status = err.statusCode;
    if (status && status < 500) return reply.code(status).send({ error: 'bad-request', message: err.message });
    if (!logged.has(err)) req.log.error({ err }, `unexpected error at ${req.method} ${req.url}`);
    return reply.code(500).send({ error: 'internal', message: 'Internal error' });
  });

  /* ---- public ---- */
  app.get('/api/health', async () => ({ ok: true, version: VERSION }));
  app.get('/api/state', async (req) => stateOf(req.session));

  app.post('/api/setup', { schema: { body: setupSchema } }, async (req, reply) => {
    const b = req.body as { username: string; password: string; setupCode?: string };
    // Whoever reaches the port first must not become the admin: the code is only in the server log
    if (cfg.setupCode && auth.needsSetup() && !sameText(b.setupCode ?? '', cfg.setupCode)) {
      authLog.warn(`wrong setup code from ${req.ip}`);
      return reply.code(403).send({ error: 'setup-code', message: 'Wrong setup code' });
    }
    const login = await auth.setup(b.username, b.password);
    authLog.info(`account created: ${login.user.name} from ${req.ip}`);
    setSessionCookie(req, reply, login);
    return stateOf(login.session);
  });

  app.post('/api/login', { schema: { body: credentialsSchema } }, async (req, reply) => {
    const b = req.body as { username: string; password: string };
    const login = await auth.login(b.username, b.password, req.ip);
    authLog.info(`signed in: ${login.user.name} from ${req.ip}`);
    setSessionCookie(req, reply, login);
    return stateOf(login.session);
  });

  /** For routes that take whole files. The login is checked before the body is read, see onRequest there */
  const LARGE_BODY = 8 * 1024 * 1024;
  /* ---- from here on only with a session (and CSRF token for changes) ---- */
  await app.register(async (api) => {
    // preValidation: without a login, do not validate input or give hints about its format
    const guard = async (req: FastifyRequest, reply: FastifyReply) => {
      if (cfg.devNoAuth) return;
      if (!req.session) return reply.code(401).send({ error: 'unauthorized', message: 'Sign-in required' });
      if (MUTATING.has(req.method) && !auth.sessions.csrfOk(req.session, req.headers['x-hpe-csrf'] as string | undefined)) {
        authLog.warn(`request without a valid security token refused: ${req.method} ${req.url} from ${req.ip}`);
        return reply.code(403).send({ error: 'csrf', message: 'Invalid security token' });
      }
    };
    api.addHook('preValidation', guard);

    api.post('/api/logout', async (req, reply) => {
      auth.sessions.destroy(req.cookies[COOKIE_SECURE] ?? req.cookies[COOKIE]);
      const name = req.session && auth.userById(req.session.userId)?.name;
      if (name) authLog.info(`signed out: ${name} from ${req.ip}`);
      clearSessionCookie(reply);
      return { ok: true };
    });

    api.post('/api/account', { schema: { body: accountSchema } }, async (req, reply) => {
      if (!req.session) return reply.code(400).send({ error: 'bad-input', message: 'No user' });
      const b = req.body as { currentPassword: string; newUsername?: string; newPassword?: string };
      const before = auth.userById(req.session.userId)?.name;
      const login = await auth.changeAccount(req.session.userId, { currentPassword: b.currentPassword, newName: b.newUsername, newPassword: b.newPassword }, req.ip);
      authLog.info(`account changed (${[login.user.name !== before && 'name', b.newPassword && 'password'].filter(Boolean).join(', ')}): ${login.user.name} from ${req.ip}`);
      setSessionCookie(req, reply, login);
      return stateOf(login.session);
    });

    const store = (): ConfigStore => {
      const st = connections.store();
      if (!st) throw Object.assign(new Error('No connection to the config folder is set up'), { statusCode: 409 });
      return st;
    };
    const place = () => { const c = connections.effective(); return c ? placeOf(c) : undefined; };

    /* Picture folders that are mounted here, and where they are or belong on the Docker host */
    const mountedImages = async () => {
      const found: ImageDirs = { icons: '', images: '' };
      for (const k of IMAGE_KINDS) for (const r of cfg.browseRoots) if (path.basename(r) === k && await fs.stat(r).then((x) => x.isDirectory(), () => false)) found[k] = r;
      const conn = connections.effective();
      const config = await hostPath(conn?.type === 'local' ? conn.dir : cfg.configDir ?? cfg.browseRoots[0] ?? '');
      const guess = config && imageDirsFor(config);
      const [icons, images] = await Promise.all(IMAGE_KINDS.map(async (k) => (found[k] && await hostPath(found[k])) || (guess && guess[k])));
      return { found, host: icons && images ? { icons, images } : null };
    };

    /* Settings as the UI needs them. The private key is never included. */
    const settingsView = async () => {
      const st = connections.settings.get();
      const publicKey = await connections.keys.publicKey();
      return {
        connection: connections.effective(),
        backups: st.backups,
        setupComplete: st.setupComplete,
        dashboardUrl: st.dashboardUrl,
        imageDirs: st.imageDirs,
        container: st.container,
        canRestart: connections.canRestart(),
        restartNeeded: st.restartNeeded,
        publicKey,
        keyFingerprint: publicKey ? publicKeyFingerprint(publicKey) : null,
        env: { configDir: cfg.configDir, browseRoots: cfg.browseRoots, localAvailable: cfg.browseRoots.some((r) => existsSync(r)), dockerProxy: !!cfg.dockerProxy, images: await mountedImages() },
      };
    };

    /* Work with a candidate connection from the wizard without saving it; without one, the active connection is used. */
    const withCandidate = async <T>(input: unknown, fn: (s: ConfigStore) => Promise<T>): Promise<T> => {
      if (!input) return fn(store());
      const candidate = await connections.build(parseConnection(input, { requireHostKey: true }));
      try { return await fn(candidate); } finally { connections.dispose(candidate); }
    };

    /* Only save picture folders that can be read */
    const checkImageDirs = async (s: ConfigStore, dirs?: ImageDirs) => {
      for (const k of IMAGE_KINDS) if (dirs?.[k]) await s.listImages(dirs[k]).catch((e: Error) => { throw new ValidationError(k, e.message.includes(dirs[k]) ? e.message : `${dirs[k]}: ${e.message}`); });
    };

    const testLine = (r: ConnectionTestResult) => r.checks.map((c) => `${c.id} ${c.ok ? 'ok' : 'failed'}`).join(', ');

    const connectionBody = { type: 'object', required: ['type'], properties: { type: { enum: ['local', 'ssh'] } } } as const;

    api.get('/api/settings', async () => settingsView());

    api.put('/api/settings', {
      schema: { body: { type: 'object', additionalProperties: false, properties: {
        connection: connectionBody, setupComplete: { type: 'boolean' }, dashboardUrl: { type: 'string', maxLength: 2048 }, container: { type: 'string', maxLength: 200 },
        restartNeeded: { const: false },
        backups: { type: 'object', additionalProperties: false, required: ['keep'], properties: { keep: { type: 'integer' } } },
        imageDirs: { type: 'object', additionalProperties: false, required: [...IMAGE_KINDS], properties: { icons: { type: 'string' }, images: { type: 'string' } } },
      } } },
    }, async (req, reply) => {
      const b = req.body as { connection?: unknown; setupComplete?: boolean; backups?: { keep: number }; dashboardUrl?: string; imageDirs?: unknown; container?: string; restartNeeded?: false };
      const keep = b.backups ? parseKeep(b.backups.keep) : undefined;
      const dashboardUrl = b.dashboardUrl === undefined ? undefined : parseDashboardUrl(b.dashboardUrl);
      const container = b.container === undefined ? undefined : parseContainer(b.container);
      const homepageStart = container === undefined || container === connections.settings.get().container ? undefined : ''; // that was the start of another container
      if (b.connection) {
        const conn = parseConnection(b.connection, { requireHostKey: true });
        const imageDirs = b.imageDirs ? parseImageDirs(b.imageDirs, conn.type) : undefined;
        // Only save what works (an empty folder without files is fine)
        const { result, failed } = await withCandidate(conn, async (s) => {
          const result = await s.test();
          const failed = result.checks.filter((c) => !c.ok && c.id !== 'files');
          if (!failed.length) await checkImageDirs(s, imageDirs);
          return { result, failed };
        });
        connLog.debug(`connection test: ${testLine(result)}`);
        if (failed.length) return reply.code(422).send({ error: 'connection-test-failed', message: 'Connection test failed', checks: result.checks });
        const before = connections.effective();
        const moved = !!before && placeOf(before) !== placeOf(conn);
        /* the restart note is about the old homepage */
        await connections.apply(conn, { keep, setupComplete: b.setupComplete, dashboardUrl, imageDirs, container, homepageStart, restartNeeded: moved ? false : undefined });
        /* the draft belongs to the files of the old folder: published into the new one it would overwrite those */
        if (moved) await drafts.clear();
      } else {
        const imageDirs = b.imageDirs ? parseImageDirs(b.imageDirs, connections.effective()?.type ?? 'local') : undefined;
        if (imageDirs && IMAGE_KINDS.some((k) => imageDirs[k])) await checkImageDirs(store(), imageDirs);
        await connections.settings.save({ backups: keep === undefined ? undefined : { keep }, setupComplete: b.setupComplete, dashboardUrl, imageDirs, container, homepageStart, restartNeeded: b.restartNeeded });
      }
      return settingsView();
    });

    const note = (patch: { restartNeeded: boolean; homepageStart?: string }) => connections.settings.save(patch).catch((e: Error) => connLog.warn(`restart note not saved: ${e.message}`));
    /* Also drops the restart note when homepage has started since the last upload. Both times come from the same Docker. */
    const homepage = async () => {
      const info = await connections.homepage();
      const { restartNeeded, homepageStart } = connections.settings.get();
      if (info && restartNeeded && Date.parse(info.startedAt) > Date.parse(homepageStart)) await note({ restartNeeded: false });
      return info;
    };
    /* Picture folders that homepage does not have, or has from another place on the host */
    const folderProblems = async (info: HomepageInfo) => {
      const { imageDirs } = connections.settings.get();
      const ssh = connections.effective()?.type === 'ssh';
      const found: Partial<Record<ImageKind, { host: string; mounted: string }>> = {};
      for (const k of IMAGE_KINDS) {
        if (!imageDirs[k]) continue;
        const host = (ssh ? imageDirs[k] : await hostPath(imageDirs[k])) ?? '';
        if (!info.mounts[k] || (host && !maySameFolder(host, info.mounts[k]))) found[k] = { host, mounted: info.mounts[k] };
      }
      return found;
    };

    api.get('/api/homepage', async () => {
      const info = await homepage();
      return { known: info && { version: info.version, folders: await folderProblems(info) }, restartNeeded: connections.settings.get().restartNeeded };
    });

    api.post('/api/homepage/restart', async () => {
      const { restartNeeded } = connections.settings.get();
      /* cleared before, not after: a picture uploaded during the restart may have come too late for it */
      if (restartNeeded) await note({ restartNeeded: false });
      try { await connections.restartHomepage(); }
      catch (e) {
        connLog.warn(`homepage not restarted: ${(e as Error).message}`);
        if (restartNeeded) await note({ restartNeeded: true });
        throw e;
      }
      connLog.info('homepage restarted');
      /* Docker is done before homepage is. A slow machine may need longer than this; that is no error */
      let info = await homepage();
      for (const end = Date.now() + 30_000; info?.state === 'starting' && Date.now() < end; info = await homepage() ?? info) await new Promise((r) => { setTimeout(r, 1000); });
      if (info?.state === 'down') connLog.warn('homepage was restarted, but Docker reports that it is not running properly');
      return { ok: true, restartNeeded: connections.settings.get().restartNeeded, state: info?.state ?? null };
    });

    /* Opens the given addresses, only when the user asks for it. The answer says no more than whether they respond. */
    api.post('/api/links/check', { schema: { body: { type: 'object', additionalProperties: false, required: ['urls'], properties: {
      urls: { type: 'array', maxItems: 20, items: { type: 'string', maxLength: 2048, pattern: '^https?://' } },
    } } } }, async (req) => {
      const { urls } = req.body as { urls: string[] };
      if (!urls.every((u) => URL.canParse(u))) throw new ValidationError('urls', 'Invalid address');
      return { problems: Object.fromEntries((await Promise.all(urls.map(async (u) => [u, await linkProblem(u)] as const))).filter(([, p]) => p !== null)) };
    });

    /* Light check for the status display in the header: reachable and readable. The full test stays in the wizard. */
    api.get('/api/connection/status', async () => {
      const st = connections.store();
      if (!st) return { ok: false, reason: 'not-configured' };
      try { await st.read(CONFIG_FILES[0]); connections.reached(st, null); return { ok: true }; } // one file is enough to show that the folder is reachable and readable
      catch (e) { connections.reached(st, e as Error); return { ok: false, reason: 'unreachable', message: (e as Error).message }; }
    });

    api.post('/api/connection/keypair', { schema: { body: { type: 'object', additionalProperties: false, properties: { regenerate: { type: 'boolean' } } } } }, async (req) => {
      const k = await connections.keys.ensure(!!(req.body as { regenerate?: boolean } | undefined)?.regenerate);
      if (k.created) connLog.info(`new SSH key pair: ${k.fingerprint}`);
      return { publicKey: k.publicKey, fingerprint: k.fingerprint, created: k.created };
    });

    api.post('/api/connection/hostkey', { schema: { body: { type: 'object', additionalProperties: false, required: ['host'], properties: { host: { type: 'string', maxLength: 253 }, port: { type: 'integer' } } } } }, async (req) => {
      const b = req.body as { host: string; port?: number };
      const c = parseConnection({ type: 'ssh', host: b.host, port: b.port ?? 22, username: 'probe', dir: '/' }) as Extract<Connection, { type: 'ssh' }>;
      return probeHostKey(c.host, c.port);
    });

    // The body is optional (without it the active connection is checked); parseConnection validates the connection itself strictly
    api.post('/api/connection/test', async (req) => {
      const b = (req.body ?? {}) as { connection?: unknown };
      const result = await withCandidate(b.connection, (s) => s.test());
      connLog.debug(`connection test: ${testLine(result)}`);
      return result;
    });

    api.post('/api/connection/browse', { schema: { body: { type: 'object', additionalProperties: false, required: ['path'], properties: { connection: connectionBody, path: { type: 'string', maxLength: 1024 } } } } }, async (req) => {
      const b = req.body as { connection?: unknown; path: string };
      /* hostPath: for a folder of this machine, the folder on the Docker host that is mounted there (the dialog shows both) */
      return withCandidate(b.connection, async (s) => ({ entries: await s.listDir(b.path), hostPath: (s instanceof LocalStore && b.path && await hostPath(b.path)) || undefined }));
    });

    /* The browser only names the machine and its config folder. The paths follow from that, so no other folder can be created */
    api.post('/api/connection/image-dirs', { schema: { body: { type: 'object', additionalProperties: false, required: ['connection'], properties: { connection: connectionBody } } } }, async (req) =>
      withCandidate((req.body as { connection: unknown }).connection, async (s) => {
        if (!(s instanceof SshStore)) throw new ValidationError('type', 'Folders are only created over SSH');
        const dirs = await s.createImageDirs();
        connLog.info(`picture folders ready: ${dirs.icons}, ${dirs.images}`);
        return { dirs };
      }));

    api.get('/api/config', async () => {
      const s = store();
      const rows = await Promise.all(CONFIG_FILES.map((name) => s.read(name)));
      return { files: rows.flatMap((r) => (r ? [{ ...r.info, text: r.text }] : [])) };
    });

    /* ---- Pictures in homepage's own folders ---- */
    await api.register(async (img) => {
      img.addHook('onRequest', guard); // before the body is read: nobody sends 10 MB without a login
      img.addContentTypeParser('application/octet-stream', { parseAs: 'buffer', bodyLimit: MAX_IMAGE }, (_req, body, done) => done(null, body));
      const params = { type: 'object', properties: { kind: { enum: [...IMAGE_KINDS] } } } as const;
      const off = (reply: FastifyReply) => reply.code(409).send({ error: 'images-off', message: 'No folder is set for these pictures' });
      const badName = (name: string) => { if (!isImageName(name)) throw new ValidationError('name', 'File name not allowed'); };

      img.get('/api/images/:kind', { schema: { params } }, async (req, reply) => {
        const dir = connections.settings.get().imageDirs[(req.params as { kind: ImageKind }).kind];
        return dir ? { files: await store().listImages(dir) } : off(reply);
      });
      img.get('/api/images/:kind/:name', { schema: { params } }, async (req, reply) => {
        const { kind, name } = req.params as { kind: ImageKind; name: string };
        badName(name);
        const dir = connections.settings.get().imageDirs[kind];
        if (!dir) return off(reply);
        const data = await store().readImage(dir, name);
        if (!data) return reply.code(404).send({ error: 'not-found' });
        // An SVG opened directly must not run scripts. A short cache, as the preview shows the same icon many times.
        return reply.header('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox").header('Cache-Control', 'private, max-age=60').type(mimeOf(name)).send(data);
      });
      img.put('/api/images/:kind/:name', { bodyLimit: MAX_IMAGE, schema: { params, querystring: { type: 'object', additionalProperties: false, properties: { overwrite: { const: '1' } } } } }, async (req, reply) => {
        const { kind, name } = req.params as { kind: ImageKind; name: string };
        badName(name);
        const dir = connections.settings.get().imageDirs[kind];
        if (!dir) return off(reply);
        if (!Buffer.isBuffer(req.body) || !matchesType(name, req.body)) throw new ValidationError('data', 'The content is not a picture of this type');
        const overwrite = !!(req.query as { overwrite?: string }).overwrite;
        if (!(await store().writeImage(dir, name, req.body, overwrite))) return reply.code(409).send({ error: 'image-exists', message: `${name} already exists` });
        connLog.info(`picture uploaded: ${kind}/${name}`);
        /* homepage reads the names at its start only. `overwrite` is sent for a file that is there: its name is known */
        if (!overwrite) await note({ restartNeeded: true, homepageStart: (await connections.homepage())?.startedAt ?? '' });
        return { url: `/${kind}/${name}` };
      });
      img.delete('/api/images/:kind/:name', { schema: { params } }, async (req, reply) => {
        const { kind, name } = req.params as { kind: ImageKind; name: string };
        badName(name);
        const dir = connections.settings.get().imageDirs[kind];
        if (!dir) return off(reply);
        const removed = await store().removeImage(dir, name);
        if (removed) connLog.info(`picture deleted: ${kind}/${name}`);
        return { removed };
      });
    });

    /* ---- Draft (quick save) ---- */
    api.get('/api/draft', async () => ({ draft: await drafts.get() }));
    api.put('/api/draft', { bodyLimit: LARGE_BODY, onRequest: guard, schema: { body: { type: 'object', additionalProperties: false, required: ['cfg', 'baseHashes'], properties: {
      cfg: { type: 'object' }, baseHashes: { type: 'object', additionalProperties: { type: ['string', 'null'] } },
      expect: { type: ['string', 'null'] },
    } } } }, async (req) => {
      const b = req.body as { cfg: object; baseHashes: Record<string, string | null>; expect?: string | null };
      const d = await drafts.put(b.cfg, b.baseHashes, b.expect);
      publishLog.debug('draft saved');
      return { savedAt: d.savedAt };
    });
    api.delete('/api/draft', { schema: { querystring: { type: 'object', additionalProperties: false, properties: { expect: { type: 'string', maxLength: 64 } } } } }, async (req) => {
      await drafts.clear((req.query as { expect?: string }).expect);
      return { ok: true };
    });

    /* ---- Own design templates ---- */
    const scalars = { type: 'object', maxProperties: 40, additionalProperties: { type: ['string', 'boolean'] } } as const;
    const templateBody = { type: 'object', additionalProperties: false, properties: {
      name: { type: 'string', maxLength: 60 },
      look: { type: 'object', additionalProperties: false, required: ['settings', 'background'], properties: { settings: scalars, background: scalars, customCss: { type: 'string' } } },
    } } as const;
    const templateId = { type: 'object', properties: { id: { type: 'string', format: 'uuid' } } } as const;
    type TemplateBody = Omit<OwnTemplate, 'id'>;
    api.get('/api/templates', async () => ({ templates: await templates.list() }));
    api.post('/api/templates', { schema: { body: { ...templateBody, required: ['name', 'look'] } } }, async (req) => {
      const { name, look } = req.body as TemplateBody;
      return { template: await templates.create(name, look) };
    });
    api.put('/api/templates/:id', { schema: { params: templateId, body: templateBody } }, async (req) =>
      ({ template: await templates.update((req.params as { id: string }).id, req.body as Partial<TemplateBody>) }));
    api.delete('/api/templates/:id', { schema: { params: templateId } }, async (req) => { await templates.remove((req.params as { id: string }).id); return { ok: true }; });

    /* ---- Publish ---- */
    const idRows = { type: 'array', items: { type: 'array', minItems: 1, items: { type: 'string', maxLength: 64 } } } as const;
    api.post('/api/publish', { bodyLimit: LARGE_BODY, onRequest: guard, schema: { body: { type: 'object', additionalProperties: false, required: ['files', 'baseHashes'], properties: {
      files: { type: 'object', additionalProperties: { type: 'object', additionalProperties: false, required: ['gen'], properties: { gen: { type: 'string' }, base: { type: 'string' }, text: { type: 'string' },
        ids: { type: 'object', additionalProperties: false, required: ['base', 'gen'], properties: { base: idRows, gen: idRows } } } } },
      baseHashes: { type: 'object', additionalProperties: { type: ['string', 'null'] } },
      force: { type: 'boolean' }, label: { type: 'string', maxLength: 200 }, draft: { type: ['string', 'null'], maxLength: 64 },
    } } } }, async (req) => {
      const { draft, ...b } = req.body as Parameters<PublishService['publish']>[1] & { draft?: string | null };
      const result = await publishing('publishing', publisher.publish(store(), b, connections.settings.get().backups.keep, place()));
      let draftKept = false;
      if (result.written.length) {
        publishLog.info(`published ${result.written.map((f) => f.name).join(', ')}, backup ${result.backup}${oldBackups(result.removedBackups)}`);
        /* `draft` = the one this window knows: another device may have saved a newer one since */
        await drafts.clear(draft).catch((e: Error) => { if (e instanceof DraftConflict) draftKept = true; else publishLog.warn(`draft could not be deleted: ${e.message}`); });
      }
      if (result.unchanged.length) publishLog.debug(`unchanged: ${result.unchanged.join(', ')}`);
      return { ...result, draftKept };
    });

    /* ---- Backups ---- */
    const idParams = { type: 'object', required: ['id'], properties: { id: { type: 'string', pattern: '^[0-9]{8}-[0-9]{6}-[0-9]{3}$' } } } as const;
    api.get('/api/backups', async () => ({ backups: await backups.list(), keep: connections.settings.get().backups.keep, place: place() }));
    api.get('/api/backups/:id', { schema: { params: idParams } }, async (req) => {
      const b = await backups.read((req.params as { id: string }).id);
      if (!b) throw new BackupNotFound();
      return b;
    });
    api.post('/api/backups', { schema: { body: { type: 'object', additionalProperties: false, properties: { label: { type: 'string', maxLength: 200 } } } } }, async (req) => {
      const label = (req.body as { label?: string } | undefined)?.label?.trim() || undefined;
      const backup = await publishing('backup', publisher.manualBackup(store(), label, place()));
      publishLog.info(`backup ${backup.id} created`);
      return { backup };
    });
    api.post('/api/backups/:id/restore', { schema: { params: idParams } }, async (req) => {
      const { id } = req.params as { id: string };
      const result = await publishing('restoring', publisher.restore(store(), id, connections.settings.get().backups.keep, place()));
      publishLog.info(`backup ${id} restored, written: ${result.restored.join(', ') || 'none'}, deleted: ${result.removed.join(', ') || 'none'}, backup before: ${result.safety}${oldBackups(result.removedBackups)}`);
      await clearDraft();
      return result;
    });
    api.delete('/api/backups/:id', { schema: { params: idParams } }, async (req) => {
      const id = (req.params as { id: string }).id;
      if (!(await backups.remove(id))) throw new BackupNotFound();
      publishLog.info(`backup ${id} deleted`);
      return { ok: true };
    });

    /* ---- Log ---- */
    api.get('/api/log', async () => ({ entries: log.entries(), base: log.level, choice: connections.settings.get().log }));
    api.put('/api/log/levels', async (req) => {
      const choice = parseLogChoice(req.body);
      await connections.settings.save({ log: choice });
      log.choose(choice);
      return { base: log.level, choice };
    });
    /* homepage's own log; entries null = the file is not there */
    api.get('/api/log/homepage', async () => {
      const text = await store().readLogTail(256 * 1024);
      return { entries: text === null ? null : parseHomepageLog(text).slice(-LOG_KEEP) };
    });

    /* ---- Newer versions of YAHEY! itself ---- */
    api.get('/api/release', async () => release.view());
    api.post('/api/release/check', async () => release.check());
    api.put('/api/release', { schema: { body: { type: 'object', additionalProperties: false, required: ['autoCheck'], properties: { autoCheck: { type: 'boolean' } } } } },
      async (req) => release.setAutoCheck((req.body as { autoCheck: boolean }).autoCheck));

    /* ---- Widget catalog: what the homepage docs add to the built-in one ---- */
    api.get('/api/catalog', async () => catalog.view());
    api.post('/api/catalog/check', async () => catalog.checkLatest());
    api.put('/api/catalog', { schema: { body: { type: 'object', additionalProperties: false, required: ['autoCheck'], properties: { autoCheck: { type: 'boolean' } } } } },
      async (req) => catalog.setAutoCheck((req.body as { autoCheck: boolean }).autoCheck));
    api.post('/api/catalog/apply', { schema: { body: { type: 'object', additionalProperties: false, properties: { ids: { type: 'array', maxItems: 1000, items: { type: 'string', maxLength: 100 } }, one: { type: 'boolean' } } } } },
      async (req) => { const { ids, one } = req.body as { ids?: string[]; one?: boolean }; return catalog.apply(ids, one); });
    api.post('/api/catalog/undo', { schema: { body: { type: 'object', additionalProperties: false, required: ['applied'], properties: { applied: { type: 'string', maxLength: 40 } } } } },
      async (req) => catalog.undo((req.body as { applied: string }).applied));
    api.post('/api/catalog/fetch-one', { schema: { body: { type: 'object', additionalProperties: false, required: ['type'], properties: { type: { type: 'string', maxLength: 100 }, info: { type: 'boolean' } } } } },
      async (req) => { const { type, info } = req.body as { type: string; info?: boolean }; return catalog.fetchOne(type, !!info); });
    api.delete('/api/catalog', async () => catalog.reset());
    /* Reading some 170 pages takes a while: one JSON line per page read, the result or the error as the last line. */
    api.post('/api/catalog/fetch', async (req, reply) => {
      const abort = new AbortController();
      reply.hijack();
      const res = reply.raw;
      res.on('close', () => abort.abort());
      res.writeHead(200, { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
      const line = (o: unknown) => { if (!res.writableEnded) res.write(JSON.stringify(o) + '\n'); };
      try {
        line({ result: await catalog.fetchDocs((done, total, name) => line({ done, total, name }), abort.signal) });
      } catch (e) {
        if (!abort.signal.aborted) {
          if (e instanceof CatalogError) catalogFailed(e); else catalogLog.error({ err: e }, 'catalogue update failed');
          line(e instanceof CatalogError ? { error: `catalog-${e.code}`, message: e.message, failed: e.failed, total: e.total } : { error: 'internal', message: 'Internal error' });
        }
      }
      res.end();
    });

  });

  /* ---- UI; fall back to index.html for paths of the single-page app ---- */
  if (cfg.webDir && existsSync(cfg.webDir)) {
    await app.register(fastifyStatic, { root: cfg.webDir, wildcard: false });
    app.setNotFoundHandler((req, reply) => {
      if (req.method === 'GET' && !req.url.startsWith('/api/')) return reply.sendFile('index.html');
      return reply.code(404).send({ error: 'not-found' });
    });
  } else {
    app.setNotFoundHandler((_req, reply) => reply.code(404).send({ error: 'not-found' }));
  }
  return app;
}
