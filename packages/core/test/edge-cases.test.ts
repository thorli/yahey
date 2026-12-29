import { describe, expect, it } from 'vitest';
import { applyImportFile, buildAll, emptyConfig } from '../src';
import { diffFlat, flatten, t } from './helpers';

type Msg = { level: string; text: string };

/** Reads a text as the given file and returns deviations from the original. */
function roundtrip(file: string, text: string) {
  let cfg: any = emptyConfig();
  // settings.yaml refers to existing groups via layout
  if (file === 'settings.yaml') cfg = applyImportFile(cfg, 'services.yaml', '- Media:\n    - A:\n        href: x\n', t as never).cfg;
  const r = applyImportFile(cfg, file, text, t as never) as { cfg: any; msgs: Msg[] };
  const out = (buildAll(r.cfg) as Record<string, string>)[file];
  return { msgs: r.msgs, ...diffFlat(flatten(text), flatten(out)) };
}

const SERVICES: Array<[string, string]> = [
  ['Anker und Merge-Key (<<: *base)', `- Media:
    - Sonarr: &base
        icon: sonarr.png
        href: http://a
        description: Serien
    - Radarr:
        <<: *base
        href: http://b
`],
  ['Flow-Schreibweise { … }', `- Media:
    - Sonarr: { icon: sonarr.png, href: "http://a", description: Serien }
`],
  ['Namen mit Doppelpunkt und #', `- "Gruppe: Eins":
    - "Dienst #1":
        href: http://a
        description: "mit: Doppelpunkt"
`],
  ['zwei Leerzeichen Einrückung, fields als Flow-Liste', `- Media:
  - Sonarr:
      icon: sonarr.png
      href: http://a
      widget:
        type: sonarr
        url: http://a
        key: abc
        fields: ["wanted", "queued"]
`],
  ['fields als Blockliste', `- Media:
    - Sonarr:
        href: http://a
        widget:
          type: sonarr
          url: http://a
          fields:
            - wanted
            - queued
`],
  ['Windows-Zeilenenden (CRLF)', '- Media:\r\n    - Sonarr:\r\n        href: http://a\r\n        description: Serien\r\n'],
  ['mehrere Widgets an einem Service', `- Media:
    - Sonarr:
        href: http://a
        widgets:
          - type: sonarr
            url: http://a
            key: k1
          - type: radarr
            url: http://b
            key: k2
`],
  ['customapi mit verschachtelten mappings', `- Media:
    - API:
        href: http://a
        widget:
          type: customapi
          url: http://a/api
          mappings:
            - field:
                "@attributes": hits
              label: Hits
              format: number
`],
];

const OTHER: Array<[string, string, string]> = [
  ['bookmarks.yaml', 'Lesezeichen mit abbr und icon', `- Developer:
    - Github:
        - abbr: GH
          href: https://github.com/
    - Gitlab:
        - icon: gitlab.png
          href: https://gitlab.com/
`],
  ['settings.yaml', 'Hintergrund, providers, quicklaunch, layout', `title: T
background:
  image: /img.jpg
  blur: sm
  opacity: 40
providers:
  openweathermap: key1
  finnhub: key2
quicklaunch:
  searchDescriptions: true
  provider: custom
  url: https://example.org/?q=
layout:
  Media:
    style: row
    columns: 4
    header: false
    tab: First
`],
  ['settings.yaml', 'Anker und Flow-Schreibweise', `title: T
headerStyle: boxed
base: &b http://example.org
instanceName: *b
layout: { Media: { style: row, columns: 2 } }
`],
  ['widgets.yaml', 'verschachtelte Optionen und Listen', `- resources:
    cpu: true
    memory: true
    disk:
      - /
      - /mnt/data
- datetime:
    text_size: xl
    format:
      timeStyle: short
      hourCycle: h23
`],
  ['docker.yaml', 'Socket, Host und TLS', `my-docker:
  host: 127.0.0.1
  port: 2375
secure:
  host: 192.0.2.1
  port: 2376
  tls:
    caFile: /ca.pem
    certFile: /cert.pem
    keyFile: /key.pem
sock:
  socket: /var/run/docker.sock
`],
];

describe('edge cases: read and written back without loss', () => {
  it.each(SERVICES)('services.yaml – %s', (_name, text) => {
    const r = roundtrip('services.yaml', text);
    expect(r.msgs.filter((m) => m.level === 'err')).toEqual([]);
    expect(r.missing).toEqual([]);
    expect(r.changed).toEqual([]);
  });

  it.each(OTHER)('%s – %s', (file, _name, text) => {
    const r = roundtrip(file, text);
    expect(r.msgs.filter((m) => m.level === 'err')).toEqual([]);
    expect(r.missing).toEqual([]);
    expect(r.changed).toEqual([]);
    expect(r.added).toEqual([]);
  });
});

describe('multi-line texts', () => {
  const text = `- Media:
    - Sonarr:
        href: http://a
        description: >
          Serien und
          Staffeln
`;
  it('are joined into one line and reported', () => {
    const r = roundtrip('services.yaml', text);
    expect(r.msgs.some((m) => m.level === 'warn' && m.text.includes('import.multilineJoined') && m.text.includes('Media › Sonarr › description'))).toBe(true);
    expect(r.changed).toEqual(['[0].Media[0].Sonarr.description: Serien und Staffeln\n  →  Serien und Staffeln']);
  });
});
