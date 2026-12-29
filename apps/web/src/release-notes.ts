import { newerThan } from '@hpe/core';

/* The release notes, embedded at build time from docs/release-notes. Loaded only when someone opens them (release-ui.tsx). */
const files = import.meta.glob('../../../docs/release-notes/*.md', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

export interface Release { version: string; notes: string }

/** All releases, newest first */
export const RELEASES: Release[] = Object.entries(files)
  .map(([path, notes]) => ({ version: path.split('/').pop()!.replace(/\.md$/, ''), notes }))
  .sort((a, b) => (newerThan(a.version, b.version) ? -1 : 1));
