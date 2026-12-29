import { describe, expect, it } from 'vitest';
import { applyImportFile, blockKeys, buildAll, checkConfig, emptyConfig, fieldMismatch, newOption, optionKind } from '../src';
import type { Service } from '../src';
import { t } from './helpers';

const FILE = '- G:\n    - S:\n        widget:\n          type: sonarr\n          url: http://a\n          key: "{{HOMEPAGE_VAR_K}}"\n          enableQueue: VALUE\n';
const load = (value: string) => applyImportFile(emptyConfig(), 'services.yaml', FILE.replace('VALUE', value), t).cfg;
const bad = (value: string) => checkConfig(load(value)).filter((f) => f.code === 'bad-switch').length;

describe('what is known about the options of a widget', () => {
  it('tells switches, fixed names and anything else apart', () => {
    expect(['url', 'enableQueue', 'hideErrors', 'fields', 'ulr', ''].map((k) => optionKind('sonarr', k))).toEqual(['known', 'switch', 'switch', 'known', undefined, undefined]);
    expect(['cpu', 'expanded', 'network', 'hideErrors'].map((k) => optionKind('resources', k, true))).toEqual(['switch', 'switch', 'known', undefined]);
    expect(optionKind('no-such-widget', 'url')).toBe(undefined);
  });

  it('adds a switch with a value: homepage shows no services at all if it is empty', () => {
    expect(newOption('sonarr', 'enableQueue')).toEqual(['enableQueue', 'true']);
    expect(newOption('sonarr', 'hideErrors')).toEqual(['hideErrors', 'true']);
    expect(newOption('sonarr', 'url')).toEqual(['url', '']);
  });

  it('reports a switch that is neither true nor false', () => {
    expect(['true', 'false', '"{{HOMEPAGE_VAR_Q}}"'].map(bad)).toEqual([0, 0, 0]);
    expect(['""', 'yes', '"false"'].map(bad)).toEqual([1, 1, 1]);
  });

  it('keeps true and "true" apart, homepage does so too', () => {
    for (const value of ['"false"', 'false', '"true"']) {
      const cfg = load(value);
      expect((cfg.groups[0].items[0] as Service).widgets[0].fields.at(-1)).toEqual(['enableQueue', value]);
      expect(buildAll(cfg)['services.yaml']).toContain(`enableQueue: ${value}\n`);
    }
    const info = applyImportFile(emptyConfig(), 'widgets.yaml', '- resources:\n    cpu: "false"\n', t).cfg;
    expect(buildAll(info)['widgets.yaml']).toContain('cpu: "false"');
  });

  it('does not call an option it knows a stranger to the widget', () => {
    expect(fieldMismatch('glances', ['url', 'metric', 'chart', 'ulr']).extra).toEqual(['ulr']);
  });

  it('reports an option that is there twice', () => {
    const cfg = load('true');
    const w = (cfg.groups[0].items[0] as Service).widgets[0];
    const twice = () => checkConfig(cfg).filter((f) => f.code === 'duplicate-option').map((f) => f.params?.key);
    w.fields.push(['', 'a'], ['', 'b']);
    expect(twice()).toEqual([]);
    w.fields.push(['url', 'http://b'], ['url', 'http://c'], ['type', 'x']);
    w.headers.push(['X-A', '1'], ['X-A', '2']);
    cfg.providers.push(['p', '1'], ['p', '2']);
    cfg.infoWidgets.push({ id: 'i', type: 'resources', fields: [['cpu', 'true'], ['cpu', 'true']] });
    expect(twice()).toEqual(['url', 'type', 'X-A', 'cpu', 'p']);
    w.fields = [['symbols', 'BTC']]; w.block = 'symbols:\n  - BTC\nrows:\n  - url: x\n';
    expect([twice()[0], blockKeys(w)]).toEqual(['symbols', ['symbols', 'rows']]);
  });

  it('keeps quotation marks typed into a free text', () => {
    const cfg = load('true');
    cfg.groups[0].items[0].description = '"true"';
    const back = applyImportFile(emptyConfig(), 'services.yaml', buildAll(cfg)['services.yaml'], t).cfg;
    expect(back.groups[0].items[0].description).toBe('"true"');
  });
});
