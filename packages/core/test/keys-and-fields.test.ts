import { describe, expect, it } from 'vitest';
import { parse, parseDocument } from 'yaml';
import { applyImportBatch, buildAll, emptyConfig, qKey } from '../src';
import { t } from './helpers';

const LS = String.fromCharCode(8232);
const BOM = String.fromCharCode(65279);

describe('qKey: quotes only when necessary', () => {
  const plain = ['FRITZ!Box', '🌐 Server & Dienste', 'Café Ü', 'Dateiablage', 'a:b', 'Media (Server) 2', 'Pi-hole', 'x-y', 'Docs / Links', 'Wetter — Ort', '100% sicher', 'a#b', 'Tom\'s Hub'];
  const quoted = [
    '', ' a', 'a ', 'a: b', 'a:', 'x #y', '#c', '- x', '-', '? x', ': x', '[a]', '{a}', '&a', '*a', '!tag', '|x', '>x', "'q", '"q', '%x', '@x', '`x', ',x',
    'true', 'False', 'null', '~', 'yes', 'No', 'on', 'OFF', '42', '-1', '3.14', '1e3', '0x1F', '.inf', '---', '...x', 'a\tb', 'line\nbreak', 'a' + LS + 'b', BOM + 'a',
  ];

  it.each(plain)('%s stays without quotes', (k) => { expect(qKey(k)).toBe(k); });
  it.each(quoted)('%j gets quoted', (k) => { expect(qKey(k)).toMatch(/^"/); });

  it('every key is read by a YAML reader exactly as this text', () => {
    for (const k of [...plain, ...quoted.filter((x) => x !== '')]) {
      const doc = parseDocument(`${qKey(k)}: 1\n`);
      expect(doc.errors, JSON.stringify(k)).toEqual([]);
      const key = (doc.contents as any).items[0].key.value;
      expect(typeof key, JSON.stringify(k)).toBe('string');
      expect(key, JSON.stringify(k)).toBe(k);
    }
  });

  it('an empty key becomes ""', () => { expect(qKey('')).toBe('""'); });
});

const SERVICES = (fields: string) => `---
- Server & Dienste:
    - FRITZ!Box:
        icon: fritzbox.png
        href: http://192.0.2.1
        widget:
          type: fritzbox
          url: http://192.0.2.1
${fields}
`;

const importServices = (text: string) => {
  const { cfg } = applyImportBatch(emptyConfig() as never, [{ name: 'services.yaml', text }] as never, t as never) as any;
  return cfg;
};
const fieldsOf = (cfg: any) => cfg.groups[0].items[0].widgets[0].fields;
const FLOW = '          fields: ["connectionStatus", "uptime", "received", "sent"]';

describe('widget fields stay a flow list', () => {
  it('flow notation in the original is output as a flow list', () => {
    const out = buildAll(importServices(SERVICES(FLOW)))['services.yaml'];
    expect(out).toContain(FLOW.trim());
    expect(out).not.toMatch(/fields:\n\s+- /);
  });

  it('a block list in the original gives the same output as the flow list', () => {
    const block = '          fields:\n            - connectionStatus\n            - uptime\n            - received\n            - sent';
    const a = buildAll(importServices(SERVICES(FLOW)))['services.yaml'];
    const b = buildAll(importServices(SERVICES(block)))['services.yaml'];
    expect(b).toBe(a);
  });

  it('the list is a field in the model, not a block', () => {
    const cfg = importServices(SERVICES(FLOW));
    expect(fieldsOf(cfg)).toContainEqual(['fields', 'connectionStatus, uptime, received, sent']);
    expect(cfg.groups[0].items[0].widgets[0].block || '').toBe('');
  });

  it('order of the fields stays: fields comes before a following key', () => {
    const text = SERVICES(FLOW + '\n          refreshInterval: 5000');
    const out = buildAll(importServices(text))['services.yaml'];
    expect(out.indexOf('fields:')).toBeLessThan(out.indexOf('refreshInterval:'));
  });

  it('entries with a comma or brackets stay a block (nothing is lost)', () => {
    const odd = '          fields:\n            - "a, b"\n            - c';
    const cfg = importServices(SERVICES(odd));
    expect(cfg.groups[0].items[0].widgets[0].block).toContain('a, b');
    const out = buildAll(cfg)['services.yaml'];
    expect(parse(out)[0]['Server & Dienste'][0]['FRITZ!Box'].widget.fields).toEqual(['a, b', 'c']);
  });

  it('content stays the same (original and output yield the same data)', () => {
    const original = parse(SERVICES(FLOW));
    const out = parse(buildAll(importServices(SERVICES(FLOW)))['services.yaml']);
    expect(out).toEqual(original);
  });

  it('names with special characters appear in the output without quotes', () => {
    const out = buildAll(importServices(SERVICES(FLOW)))['services.yaml'];
    expect(out).toContain('- FRITZ!Box:');
    expect(out).toContain('- Server & Dienste:');
  });
});
