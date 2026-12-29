# Catalogue comparison (`scripts/update-catalog.mjs`)

Compares the editor's widget catalogue (`packages/core/src/catalog.ts`) with the [homepage](https://github.com/gethomepage/homepage) project and rewrites it when needed. A comparison UI in the browser helps with reviewing.

> The tool's UI and its messages are still in German. Labels and messages quoted below are therefore given in German, with an English gloss where it helps.

## Purpose

The catalogue provides the editor with

- the **widget templates** (type, display name, config keys with example values),
- the **allowed `fields` values** per widget,
- the **nested block** (`b`) for widgets with lists or substructures (e.g. `customapi`, `calendar`),
- the **info widgets** of the header bar.

homepage changes these things with every release. The tool shows what changed and generates the new lists.

## Quick start

In the project folder:

```bash
node scripts/update-catalog.mjs
```

This takes the latest homepage release, downloads the files it needs (a few seconds the first time) and starts the UI on <http://127.0.0.1:8099/>. Stop it with Ctrl+C.

Requirements: Node 24 (uses `fetch`), internet access on the first run. No additional packages are needed.

## Invocations

| Invocation | Effect |
|---|---|
| `node scripts/update-catalog.mjs` | start the UI, latest release |
| `node scripts/update-catalog.mjs --ref v2.5.0` | a specific tag |
| `node scripts/update-catalog.mjs --ref main` | branch `main` (corresponds to the latest release) |
| `node scripts/update-catalog.mjs --ref dev` | branch `dev` (development state, not stable) |
| `node scripts/update-catalog.mjs --report` | only print a summary, write nothing |
| `node scripts/update-catalog.mjs --auto` | write the proposal to `catalog.ts` without the UI |
| `node scripts/update-catalog.mjs apply choice.json` | write a choice saved in the UI |
| `node scripts/update-catalog.mjs --offline` | use only the cache, no network |
| `node scripts/update-catalog.mjs --port 8100` | different port for the UI (default 8099) |
| `node scripts/update-catalog.mjs --out folder` | store the report as `report.html` and `report.json` |
| `node scripts/update-catalog.mjs --catalog file.ts` | read and write another file instead of `packages/core/src/catalog.ts` (for testing) |

Options can be combined.


## How the entries are built

### Allowed `fields` values

- Labels such as `adguard.queries` become `queries` (prefix = type or folder name). Other prefixes stay complete, e.g. `resources.cpu` or `widget.status`.
- If a widget builds its labels at runtime, the list may be incomplete. Such widgets get the hint "dynamisch" (dynamic).

### How config keys and the block come from the docs

From the first YAML example (options that only later examples show go to `o`) with `widget:` and `type:` on the docs page:

- Top-level keys with a simple value (`url`, `key`, `username` …) become `f`. Values are taken over unchanged, comments at the end of a line (` # …`) are dropped.
- Keys with an empty or nested value (`headers:`, `mappings:` …) become `b`. This is the text without comments and blank lines.
- `type` is dropped. "Allowed fields: …" in the docs provides the docs list used for the comparison.

### Kinds and values of options

Every option gets a kind (`text`, `switch`, `list`, `free` = text with suggestions, `multi` = several values) and, where known, its values and the default. They end up in `o` of an entry, but only where they say more than the example does.

| Letter in the UI | Source |
|---|---|
| D | docs: all YAML examples of the page, the comments behind the values ("possible values a, b - defaults to a"), and sentences such as "Allowed values for `x`: …" |
| Q | source: values an option is compared with, or the keys of the table it is looked up in |
| R | pages the docs link to, at the moment MDN for `Intl.DateTimeFormat` and `<iframe>`. The table is in `refs.mjs`: a link does not say which option it is about, so a new one is added by hand |
| I | you: a correction from `options.json` |

The editor accepts any other value for every kind. The update inside the editor uses the same parser, but only the docs, never source or linked pages.

## The comparison UI

On the left the list of all widgets with search and filters, on the right the detail view. Two tabs: service widgets and info widgets.

**List:** A coloured dot per status (new, changed, equal, only in the old catalogue), a warning sign ⚠, a pencil ✎ for your own changes. Filters: all, new, changed, equal, old only, hints, changed by me.

**Detail view of a service widget:**

- Header with status, the switch "im Katalog behalten" (keep in the catalogue), links that open in a new tab and hints about anomalies.
The sections follow the order in which a widget is built:

1. **General:** display name, docs page (and for aliases the page of the target) – old catalogue, docs and result side by side.
2. **Config keys:** the fields the editor puts into the widget template (`url`, `key`, `username` …), with example values. A table with the old and new version, a checkbox to include a key and an example value to edit. Keys that only the old catalogue knows are deselected by default.
3. **Allowed `fields` values:** the values that may appear under `fields` for the widget (which numbers the tile shows). Chips that mark the origin: **K** old catalogue (Katalog), **D** docs (Doku), **Q** detected by the tool. Each value can be selected or deselected, and you can add your own values in the input field.
4. **Nested block:** a template for options that cannot be expressed as a simple key-value pair because they contain lists or substructures (e.g. `mappings` and `headers` for `customapi`, `integrations` for `calendar`, `metrics` for `prometheusmetric`, `watchlist` for `stocks`). The editor inserts the text as the initial value of the field "verschachtelte Optionen (YAML)" (nested options). Old catalogue, docs and result side by side; "übernehmen" (adopt) copies one side into the result.

**Marked yellow** (same colour as the "changed" dot) is everything that changes compared with the old catalogue: rows and chips with the suffix **neu** (new) or **entfällt** (removed), fields marked **geändert** (changed), result fields and the block with differing text. Each heading also shows how many changes its section has. A completely new widget has no old catalogue to compare with, so there is no yellow marking.
- Collapsible: the raw docs example and the detected fields.
- "Auf Vorschlag zurücksetzen" (reset to proposal) per widget, "Alles auf Vorschlag" (everything to proposal) in the footer.

**Info widgets:** display name, docs page, the "geprüft" (verified) marker and the options with example values, each shown side by side.

**Footer:** number of entries that differ from today's catalogue; "Auswahl als JSON speichern" (save choice as JSON); **"In catalog.ts schreiben"** (write to catalog.ts).

The choice is kept in the browser (local storage, separate per homepage state) and survives a reload.

### Proposal (initial values)

| Information | Proposal |
|---|---|
| Type present in homepage | include |
| Type only in the old catalogue | remove (hint "nur im alten Katalog", only in the old catalogue) |
| Display name, docs page, `f`, `b` | from the docs, otherwise the old catalogue |
| `fields` values | detected values (docs order where available), otherwise docs, otherwise old catalogue |
| Alias | docs and fields of the target; name "<target> (Alias <type>)" |
| Info widget without docs (e.g. `weatherapi`) | include with an empty options list |
| `verified` for a new info widget | `false` |

### Hints in the detail view

| Hint | Meaning |
|---|---|
| Die Doku nennt keine `fields`-Liste (the docs name no `fields` list) | only the detected values are available |
| dynamisch (dynamic) | labels partly built at runtime; check the list |
| Konfig-Schlüssel weichen ab (config keys differ) | the docs' `f` differs from the old catalogue |

## Display names that survive updates (`names.json`)

By default the display name is the title of the docs page. Where that is badly written (`ical`, `Seerr Widget`), put your own name into `scripts/catalog/names.json`:

```json
{
  "service": { "ical": { "name": "iCal", "docTitle": null } },
  "info":    { "unifi_console": { "name": "UniFi Controller", "docTitle": "Unifi Controller" } }
}
```

- The key is the `type` value. `name` always wins over the docs title, in the UI, with `--auto` and with `apply`.
- `docTitle` is the docs title at the time of your decision (`null` if there is no docs page). If the docs title is different in a later release, the summary lists it under "Anzeigenamen mit geänderter Doku" and the detail view shows a hint. Your name stays; update `docTitle` (or the name) after you looked at it.
- In the UI, the row "names.json" below the display name has the buttons "Dauerhaft festlegen" (keep this name for good), "Als festgelegten Namen übernehmen" (take the edited name), "Name behalten" (accept the new docs title as reference after a drift hint) and "Doku-Titel übernehmen" (remove the entry). The changes are written to `names.json` together with "In catalog.ts schreiben" (also with `apply`); until then they stay in the browser. You can still edit the file by hand.
- Overridden entries carry the hint "Der Anzeigename kommt aus names.json".

## Corrections of options that survive updates (`options.json`)

In the UI, section 3 "Werte der Optionen" changes kind, values, default and example of an option, adds one the docs do not mention ("Feld hinzufügen") or leaves one out ("Nicht in den Katalog"). The changes go to `scripts/catalog/options.json` together with "In catalog.ts schreiben" (also with `apply`) and win over every later proposal, also with `--auto`:

```json
{ "service": { "truenas": { "nasType": { "o": { "k": "list", "v": ["scale", "core"], "d": "scale" }, "was": { "k": "text" } } } },
  "info":    { "datetime": { "format.timeZone": { "o": { "k": "text", "e": "Europe/Vienna" }, "was": null } } } }
```

- `o` is what the catalogue gets (`k` kind, `v` values, `d` default, `e` example), `null` leaves the option out.
- `was` is what the docs said at the time (`null` if nothing). When they say something else later, the entry gets a hint and your correction stays. When they say the same as you, the hint tells you the correction can go.
- When docs and source spell a name differently, both are offered. The hint also says when homepage does not hand the source's name to the widget; the option then has no effect in either spelling (`allowFullscreen` of `iframe` in 2.10). The filter "neu und Hinweise" shows everything that needs a look.

## Writing and output format

"In catalog.ts schreiben" (or `--auto` or `apply`) replaces only the following in `catalog.ts`:

- the `WIDGET_CATALOG` block with its comment and the `CATALOG_META` constant,
- the `INFO_WIDGETS` block.

Everything else in the file stays unchanged, including the line endings (CRLF or LF). Entries are sorted by docs page (service widgets) or type (info widgets). A second run with the same choice produces an identical file.

`CATALOG_META` contains the release or branch, commit and date of the homepage state (`{"ref":"v2.5.0","sha":"…","date":"2026-10-10"}`). The comment above the catalogue also states when the tool ran.

The letters are the short names in the catalogue format of `catalog.ts`: `s` docs page, `d` page of the target for aliases, `t` type value, `n` name, `f` config keys (fields of the template), `a` allowed fields values, `b` nested block. They no longer appear in the UI, where the sections are spelled out.

Service widget entry format: `{s:"docs page", d:"page of the target for aliases", t:"type value", n:"name", f:[["key","example"],…], a:["fields value",…], b:"block"}` (`d`, `a`, `b` only if present). Info widget: `{ type, label, doc, verified, fields: [[key, value],…] }`.

Check after writing:

```bash
git diff packages/core/src/catalog.ts
npm test
npm run typecheck
```

### JSON file of the choice

"Auswahl als JSON speichern" creates a file with the finished entries:

```json
{ "meta": { "name": "v2.5.0", "sha": "…", "date": "…" },
  "widgets": [ { "s": "adguard-home", "t": "adguard", "n": "Adguard Home", "f": [["url", "…"]], "a": ["queries"] } ],
  "info":    [ { "type": "datetime", "label": "Date & Time", "doc": "datetime", "verified": true, "fields": [["text_size", "xl"]] } ] }
```

This lets you keep a choice or carry it over to another machine: `node scripts/update-catalog.mjs apply file.json`. Before writing, the tool checks that types are unique and that every entry has page, type, name and fields.

## Cache and network

- Downloaded files live in `.cache/homepage/<commit>/` (in `.gitignore`, not in the repository). That is about 350 small files per state. Deleting them is harmless, they are downloaded again when needed.
- `.cache/homepage/refs.json` remembers which commit belonged to which tag or branch; this is why `--offline` works with the same name.
- Requests go to `api.github.com` (release, commit, file list: 3 to 4 calls) and `raw.githubusercontent.com` (files of homepage and the linked MDN pages; those are in `.cache/homepage/refs/`).
- Without authentication GitHub allows 60 API calls per hour. If that is not enough, set `GITHUB_TOKEN` (any token without special permissions is enough, it is only used for the requests).
- `--ref latest` (the default) fetches the latest **release**, not the `dev` branch. The `main` branch corresponds to the latest release; `dev` may contain changes that are in no release yet.

## Security

- The UI listens on `127.0.0.1` only (this machine).
- For writing it uses a random token that only appears in the page just served. Foreign pages in the browser therefore cannot write to `catalog.ts`.
- The tool does not execute anything it downloads from GitHub; the files are only read as text. Your own `catalog.ts` is evaluated for reading in an isolated context (Node `vm`).

## Files

| File | Purpose |
|---|---|
| `scripts/update-catalog.mjs` | invocation, options, server of the UI |
| `scripts/catalog/fetch.mjs` | determine the state (release, tag, branch), download and cache files |
| `scripts/catalog/build.mjs` | read the downloaded files, produce proposal and report |
| `scripts/catalog/refs.mjs` | values from pages the docs link to |
| `scripts/catalog/options.json` | corrections of options |
| `scripts/catalog/page.mjs` | comparison UI (a single HTML page with embedded data) |
| `scripts/catalog/write.mjs` | validate and write to `catalog.ts` |
| `packages/core/test/catalog.test.ts` | plausibility test of the catalogue (unique types, fields, alias targets) |

## Troubleshooting

| Message or problem | Cause and remedy |
|---|---|
| `HTTP 403 (GitHub-Limit erreicht …)` | Hourly limit of GitHub requests. Try again later or set `GITHUB_TOKEN`. |
| `Offline: … nicht im Zwischenspeicher` | `--offline` without an earlier run for this state. Start once without `--offline`. |
| `address already in use` | Port 8099 is taken (e.g. a second UI). Use `--port 8100` or stop the other one. |
| `Block WIDGET_CATALOG in catalog.ts nicht gefunden` | The comments or names in `catalog.ts` were changed. The blocks must start with `/* Catalog of all service widgets` or `/* Info widgets` and end with `];`. |
| `Typ doppelt: …` | A type appears twice in the choice; deselect one entry. |
| Page does not show changes to the script | The page is generated at startup. Restart the script. |
| Wrong or missing `fields` for a widget | Read the hints in the detail view, compare the detected fields with the docs, add values by hand. |

## Limits

- The `fields` values are detected with a text search, so a list can be incomplete (see above).
- Example values come from the docs; they are presets, not verified values.
- Not covered: options inside nested blocks of service widgets (e.g. `integrations` of `calendar`) and language-dependent texts from homepage's translation files.
- The `verified` flag of info widgets is maintained by a human; new entries start with `false`.
