import { describe, expect, it } from 'vitest';
import { pathCrumbs } from '../src/wizard';

describe('pathCrumbs', () => {
  it('splits a POSIX path, root first', () => {
    expect(pathCrumbs('/opt/homepage/config')).toEqual([
      { label: '/', path: '/' }, { label: 'opt', path: '/opt' },
      { label: 'homepage', path: '/opt/homepage' }, { label: 'config', path: '/opt/homepage/config' },
    ]);
    expect(pathCrumbs('/')).toEqual([{ label: '/', path: '/' }]);
    expect(pathCrumbs('/config/')).toEqual([{ label: '/', path: '/' }, { label: 'config', path: '/config' }]);
  });
  it('keeps the drive and the backslashes of a Windows path', () => {
    expect(pathCrumbs('C:\\data\\x')).toEqual([
      { label: 'C:\\', path: 'C:\\' }, { label: 'data', path: 'C:\\data' }, { label: 'x', path: 'C:\\data\\x' },
    ]);
  });
  it('has no parts for the list of roots', () => { expect(pathCrumbs('')).toEqual([]); });
});
