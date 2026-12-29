import { describe, expect, it } from 'vitest';
import { applyEditedText, applyImportBatch, buildAll, emptyConfig, lossyFiles, readYaml, workingText } from '../src';
import type { Config, Service } from '../src';
import { t } from './helpers';

const load = (files: Record<string, string>) => applyImportBatch(emptyConfig(), Object.entries(files).map(([name, text]) => ({ name, text })), t).cfg;
const service = (cfg: Config) => cfg.groups[0].items[0] as Service;
const out = (cfg: Config) => workingText(cfg, 'services.yaml', buildAll(cfg)['services.yaml']);

/* what homepage has to read, in the spellings a file may use */
const VALUES = ['^\\d+: x', 'say "hi": \'you\'', "it's: a \\ path", 'a" # b', "'quoted'", '"quoted"', 'tab\there: x', '\\', '# hash', 'true', '1'];
const widget = (value: string) => `- G:
    - S:
        widget:
          type: customapi
          url: http://a
          mappings:
            - field: ${JSON.stringify(value)}
              label: L
              remap:
                - value: ${JSON.stringify(value)}
                  to: ${JSON.stringify(value)}
          highlight:
            f:
              string:
                - level: good
                  when: regex
                  value: ${JSON.stringify(value)}
`;

describe('quoted values in mappings and highlight', () => {
  it.each(VALUES)('%j is shown as it is meant', (value) => {
    const w = service(load({ 'services.yaml': widget(value) })).widgets[0];
    expect([w.mappings[0].field, w.mappings[0].remap[0].value, w.mappings[0].remap[0].to, w.highlight[0].rules[0].value]).toEqual([value, value, value, value]);
  });

  it.each(VALUES)('%j survives a change next to it', (value) => {
    const cfg = load({ 'services.yaml': widget(value) });
    const w = service(cfg).widgets[0];
    w.mappings[0].label = 'New'; w.highlight[0].rules[0].level = 'warn';
    const data = (readYaml(out(cfg)).data as any)[0].get('G')[0].get('S').get('widget');
    expect(data.get('mappings')[0].get('label')).toBe('New');
    expect([data.get('mappings')[0].get('field'), data.get('highlight').get('f').get('string')[0].get('value')].map(String)).toEqual([value, value]);
  });
});

describe('files that cannot keep everything', () => {
  const files = { 'services.yaml': '- G:\n    - S: {href: http://a, foo: bar}\n', 'settings.yaml': 'title: x\n', 'widgets.yaml': '- search:\n    provider: google\n' };

  it('are named before a text edit makes the loss final, for linked files too', () => {
    const cfg = load(files);
    expect(lossyFiles(cfg, 'settings.yaml')).toEqual([]);
    service(cfg).href = 'http://b';
    expect(out(cfg)).not.toContain('foo');
    expect(lossyFiles(cfg, 'services.yaml')).toEqual(['services.yaml']);
    expect(lossyFiles(cfg, 'settings.yaml')).toEqual(['services.yaml']);
    expect(applyEditedText(cfg, 'settings.yaml', 'title: y\n', t).cfg.edited).toHaveProperty(['services.yaml']);
    expect(lossyFiles(cfg, 'widgets.yaml')).toEqual([]); // stands alone: editing it leaves services.yaml as it is
  });

  it('an unreadable file nobody touched loses nothing', () => {
    expect(lossyFiles(load({ ...files, 'services.yaml': '- G: [\n' }), 'settings.yaml')).toEqual([]);
  });
});
