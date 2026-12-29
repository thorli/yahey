import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { newerThan } from '@hpe/core';
import { RELEASES } from '../src/release-notes';
import { Notes, newsSince, releaseNote, releasesAfter, upToDate, updatingOf } from '../src/release-ui';

const html = (text: string) => renderToStaticMarkup(createElement(Notes, { text }));

describe('release notes', () => {
  it('the newest release comes first', () => {
    const order = RELEASES.map((r) => r.version);
    expect(order.at(-1)).toBe('1.0.0'); // the first public release
    order.slice(1).forEach((older, i) => expect(newerThan(order[i], older), `${order[i]} before ${older}`).toBe(true));
  });
  it('all real notes are shown without leftover Markdown', () => {
    for (const { version, notes } of RELEASES) {
      const out = html(notes);
      expect(out.length, version).toBeGreaterThan(100);
      expect(out.replace(/<code.*?<\/code>/g, ''), version).not.toMatch(/\*\*|`|\]\(/);
    }
  });
  it('"Updating" stays, "Images" ends at the next heading', () => {
    expect(html('# T\n\n## Images\nweg\n\n## Updating\nNothing')).toBe('<div class="text-fg-2"><h4 class="mt-4 font-semibold text-fg">Updating</h4><p class="my-2">Nothing</p></div>');
  });
  it('HTML and addresses other than https stay text', () => {
    const out = html('<script>x</script> [a](javascript:x) [b](http://x.y) [c](https://x.y)');
    expect(out).toContain('&lt;script&gt;');
    expect(out.match(/<a /g)).toHaveLength(1);
    expect(out).toContain('[a](javascript:x) [b](http://x.y)');
  });
});

describe('note after an update', () => {
  it('tells what the last read version was', () => expect(newsSince('0.9.9', '0.9.7', true)).toBe('0.9.7'));
  it('a new browser has missed nothing, one that was used before has', () => expect([newsSince('0.9.9', null, false), newsSince('0.9.9', null, true)]).toEqual([null, '']));
  it('the same or an older version is no news', () => expect([newsSince('0.9.9', '0.9.9', true), newsSince('0.9.8', '0.9.9', true)]).toEqual([null, null]));
});

describe('newer versions', () => {
  const view = (versions: string[], over = {}) => ({ autoCheck: true, checkedAt: '2026-12-29T00:00:00Z', failed: false, releases: versions.map((version) => ({ version, notes: '' })), ...over });
  const after = (version: string, versions: string[]) => releasesAfter(version, view(versions)).map((r) => r.version);

  it('names those after the running one, also skipped ones, newest first', () => {
    expect(after('1.0.0', ['1.0.0', '1.0.9', '1.0.10', '0.9.9'])).toEqual(['1.0.10', '1.0.9']);
  });
  it('a build that is no release is never compared', () => {
    expect(after('1.0.0-beta.1', ['1.0.1'])).toEqual([]);
    expect(upToDate('1.0.0-beta.1', view(['1.0.0']))).toBe(false);
  });
  it('claims to be up to date only after an answer that shows it', () => {
    expect(upToDate('1.0.1', view(['1.0.1', '1.0.0']))).toBe(true);
    expect([upToDate('1.0.0', view(['1.0.1'])), upToDate('1.0.0', view([])), upToDate('1.0.0', view(['1.0.0'], { failed: true })), upToDate('1.0.0', view(['1.0.0'], { checkedAt: null })), upToDate('1.0.0', null)]).toEqual([false, false, false, false, false]);
  });
  it('a newer version comes before the news, the news before the question', () => {
    const open = view([], { autoCheck: null });
    expect([releaseNote('1.0.1', '', '', open), releaseNote('', '', '', open), releaseNote('', '', null, open), releaseNote('', '', null, view([])), releaseNote('', '', null, null)]).toEqual(['available', 'news', 'ask', null, null]);
  });
  it('hiding counts for that version only', () => {
    expect([releaseNote('1.0.1', '1.0.1', null, view([])), releaseNote('1.0.2', '1.0.1', null, view([]))]).toEqual([null, 'available']);
  });
  it('finds what to read before updating', () => {
    expect(updatingOf('# T\r\n\r\n## Updating\r\nFirst\r\n\r\nSecond\r\n\r\n## Images\r\nx')).toBe('First\r\n\r\nSecond');
    expect([updatingOf('## Updating\nEnd'), updatingOf('## New\nUpdating')]).toEqual(['End', '']);
  });
});
