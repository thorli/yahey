/**
 * ssh2 is a CommonJS package. Under Node (and thus under tsx) its names cannot be fetched directly via
 * `import { Client } from 'ssh2'`; in the bundled server and in vitest that would work. This file fetches them
 * via the default export, which works everywhere.
 */
import * as ns from 'ssh2';

const m = ((ns as unknown as { default?: typeof ns }).default ?? ns) as typeof ns;

export const Client = m.Client;
export type Client = InstanceType<typeof m.Client>;
export const Server = m.Server;
export const utils = m.utils;
export type { SFTPWrapper } from 'ssh2';
