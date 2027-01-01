# Development guide

How the repository is laid out and how to work on it. For installation and use see the [README](../README.md).

## Repository layout

| Path | Content |
|---|---|
| `packages/core` | configuration model, reading and writing YAML (comment-preserving patcher), widget catalogue, language parser. No UI; has the unit tests with realistic fixtures |
| `apps/web` | the web interface (React, Vite, Tailwind) |
| `apps/server` | the server (Fastify): serves the interface, connects to the config folder (local or SSH), sign-in, drafts, publishing, backups |
| `scripts/` | Windows start script, licence list, release build, Linux test run, and the [tool for the widget catalogue](../scripts/catalog/README.md) |
| `german.lang`, `english.lang`, `example.lang` | interface texts and a template for a new language |
| `docs/` | this guide, the [tour](tour.md), the [security notes](security.md), the release notes and the screenshots |
| `examples/demo-config/` | a complete made-up homepage configuration (all nine files); used for the screenshots and checked by `packages/core/test/demo-config.test.ts` |
| `dev/` | **local only**, not in Git: your own test config (`dev/config`) and data (`dev/data`) |

## Working on it

Node 24 is used for development (the server bundle targets Node 22+).

```bash
npm ci
npm run dev          # web interface on http://127.0.0.1:5173
npm run dev:server   # server on http://127.0.0.1:8085
npm test             # tests of core, web and server
npm run typecheck
npm run build        # builds apps/web/dist and apps/server/dist/server.mjs
```

On Windows PowerShell the execution policy may block `npm.ps1`; use `npm.cmd …` then.

The dev server proxies `/api` to the server on port 8085. Without a server the interface also runs on its own in the browser (example data, stored in `localStorage`), which is handy for working on the UI.

### Server for development

```bash
HPE_CONFIG_DIR=../../packages/core/test/fixtures HPE_DEV_NOAUTH=1 npm run dev:server
```

`HPE_DEV_NOAUTH=1` opens the API without sign-in and is for development only; the server refuses to start with it unless it listens on `127.0.0.1`. The other variables are described in the [README](../README.md#environment-variables). For a **mounted-folder** connection the config folder must lie inside `HPE_BROWSE_ROOTS`. To try the SSH connection without a real machine: `npx tsx apps/server/test/helpers/dev-sftp.ts` (development only, accepts any key).

### Debug mode

Start the server with `HPE_DEBUG=1` (Windows script: `-DebugMode`) to make debug views **available**. In the browser `Alt+Shift+D` switches them on and off (the choice is remembered in the browser). While on, a "Debug" pill shows in the header. Only in debug mode you get: the raw "Generated" view in the YAML tab, the split view (preview and code side by side), technical hints in the YAML tab and the style guide page (`?styleguide`).

### Log

`apps/server/src/log.ts` writes the server log in the format of homepage: `[time] level: <part> text`. The parts are `server`, `http`, `auth`, `publish`, `connection` and `catalog`. Set the level with `HPE_LOG_LEVEL` or under **Settings → Log**, there also per part. The last 1000 entries are kept in memory for that page. `homepage-log.ts` reads homepage's own log for it and hides recognisable secrets.

- `error`: something failed. `warn`: it goes on, but someone should look. `info`: something was changed. `debug`: everything else, including every request.
- One line per event, logged by the part that knows the reason.
- Never log passwords, tokens, keys, the content of files, or the name typed at a failed sign-in (now and then it is the password).

## Tests

Tests live next to the code (`packages/core/test`, `apps/web/test`, `apps/server/test`) and run with Vitest. The core tests read the files in `packages/core/test/fixtures/` – made-up demo files with documentation addresses, deliberately containing the odd cases (comments, emoji, flow style, `customapi` mappings) that real files have.

Never commit files from your own `dev/config`: they contain your addresses and keys.

## Interface texts

`german.lang` and `english.lang` are the only sources of the built-in texts. Vite embeds them at build time (`apps/web/src/builtin-lang.ts`), so there is nothing to generate. A test checks that both languages have the same keys and that every key used in the code exists.

To add a language: copy `example.lang`, translate the values (not the keys), put the file next to `german.lang` and add its name to the pattern in `apps/web/src/builtin-lang.ts`.

## Release notes

The build embeds `docs/release-notes/*.md`, and the help menu shows them. So the notes for a version have to be finished before its image is built. The editor understands `##` headings, paragraphs, `-` lists on one level, bold, italics, code and `https://` links; anything else shows up as plain text. The section `## Images` is left out, because it describes the files attached on GitHub.

Who is on an older version reads the same notes from the GitHub release (`apps/server/src/release-check.ts`). The section `## Updating` is shown to them separately, next to the command, so write there what someone has to know before updating. Drafts, pre-releases and releases without attached files aren't reported.

## Branches and releases

`main` is the only branch in this repository. Work happens in branches of forks or private copies and is merged as one commit (squash). Start a branch that lives on again from `main` afterwards, or the next merge runs into conflicts. GitHub runs the type check, the build and all tests for every pull request (`.github/workflows/test.yml`). `sh scripts/test-linux.sh` runs the same in a container on your machine, for the last commit.

A release, for example 1.0.1:

1. Set the version in the four `package.json` files, `package-lock.json`, `VERSION` in `apps/server/src/app.ts` and the examples in the README. Write `docs/release-notes/1.0.1.md`. Commit and tag `v1.0.1`, but don't push yet.
2. `sh scripts/test-linux.sh v1.0.1`, then `sh scripts/build-release.sh v1.0.1`. The second builds both images from the tag and puts the files for the release into `dev/rel-1.0.1/`. Try the image.
3. Push `main` and wait until the tests on GitHub have passed. Only then push the tag: a pushed tag can't be moved. If the tests fail, fix it, set the local tag again and go back to step 2.
4. Run `build-release.sh` again with `--push` to upload the image to `ghcr.io`.
5. Create the GitHub release with the notes and the files **last**: from then on running editors report the new version. This needs the [GitHub CLI](https://cli.github.com/), signed in once with `gh auth login`:

   ```bash
   (cd dev/rel-1.0.1 && sha256sum -c SHA256SUMS) &&
   git show v1.0.1:docs/release-notes/1.0.1.md | tail -n +3 |
     gh release create v1.0.1 --repo thorli/yahey --verify-tag --title "YAHEY! 1.0.1" --notes-file - dev/rel-1.0.1/*
   ```

   `tail` leaves out the heading, which GitHub shows as the title. `--verify-tag` stops if the tag isn't on GitHub yet; without it GitHub would create one. The release stays a draft until all files are uploaded. If the upload breaks off, delete the draft on GitHub and run the command again. A beta also needs `--prerelease`.

`npm run build` also writes `licenses.txt`, with the licences of all packages and fonts in the bundles. The editor serves it at `/licenses.txt`.

## The widget catalogue

`packages/core/src/catalog.ts` holds the built-in catalogue (widget templates, config keys, allowed `fields` values) and is brought up to date for a release. `packages/core/src/catalog-docs-base.ts` records what the homepage docs said at that moment. Both are generated, so please do not edit them by hand.

The editor's own update (**Help → Widget catalogue**) compares the live docs on `gethomepage.dev` against that record and only adds what is new. What was taken over is kept per widget as an overlay in `catalog.json`; it goes away when a release ships a newer built-in catalogue. **Compare with the docs** in a widget form does the same with one page. The parser for the docs pages is `packages/core/src/catalog-docs.ts`, the server side `apps/server/src/catalog-update.ts`.

## Windows start script

`scripts\start-app.bat` (or `scripts\start-app.ps1`) installs missing packages, builds the interface and server when needed, first looks for a server already running on the port and ends it (a server of this project, including a `tsx watch` development server; a foreign program is left alone unless you pass `-Force`), then starts the server and opens the browser. If Windows does not reveal who owns the port, the project's own server processes are found by their command line.

| Parameter | Effect |
|---|---|
| `-Port 8090` | different port (default 8085) |
| `-NoBrowser` | do not open the browser |
| `-Rebuild` | always rebuild interface and server |
| `-DebugMode` | make debug mode available (`HPE_DEBUG=1`) |
| `-Stop` | stop the instance on the port, start nothing |
| `-NoRestart` | do not stop a running instance, abort instead |
| `-Force` | also stop a foreign program on the port |
| `-DataDir D:\folder` | data folder (default `data`, or `dev\data` if it exists) |
| `-ConfigDir D:\homepage\config` | use a local config folder instead of SSH |
| `-BindAddress 0.0.0.0` | reachable from the home network (no HTTPS – trusted networks only) |

## Docker image

The `Dockerfile` has two stages: it builds the interface and the server bundle with Node 24 and copies only the bundle (`server.mjs`, no `node_modules` needed) and the built interface into a small Node image. `docker-entrypoint.sh` starts as root only to hand `/data`, and `/icons` and `/images` while they are empty, to `PUID:PGID` (default 1000:1000) and runs the server as that user; with a `user:` line the container never runs as root. The base image is pinned to an exact version in both `FROM` lines; raise them together. The health check calls `/api/health`.

```bash
docker buildx build --platform linux/amd64 -t yahey:amd64 --load .
docker buildx build --platform linux/arm64 -t yahey:arm64 --load .
```

Building the other architecture works through emulation (Docker Desktop includes it) and is slow; a native build on the target machine is faster.
