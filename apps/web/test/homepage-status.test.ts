import { expect, it } from 'vitest';
import { isNewer, missingLines } from '../src/homepage-status';

it('compares releases only: main and nightly have no number', () => {
  expect(isNewer('v2.11.0', 'v2.9.4')).toBe(true);
  expect([isNewer('2.10.0', 'v2.10.0'), isNewer('v2.10.0', 'v2.11.0'), isNewer('v2.11.0', 'main'), isNewer('nightly', 'v2.11.0'), isNewer('', 'v2.11.0')]).toEqual([false, false, false, false, false]);
});

it('offers lines for folders homepage does not have, not for one it takes from elsewhere', () => {
  expect(missingLines({ icons: { host: '/opt/homepage/icons', mounted: '' }, images: { host: '', mounted: '' } }))
    .toBe('- /opt/homepage/icons:/app/public/icons\n- /path/to/homepage/images:/app/public/images');
  expect(missingLines({ icons: { host: '/opt/homepage/icons', mounted: '/srv/pictures' } })).toBe('');
  expect(missingLines({})).toBe('');
});
