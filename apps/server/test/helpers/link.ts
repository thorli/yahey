import { symlink } from 'node:fs/promises';

/** Windows needs special rights for links: there the test is reported as skipped. Everywhere else a failure is a failure. */
export async function linkOrSkip(ctx: { skip(note?: string): void }, target: string, link: string): Promise<void> {
  try { await symlink(target, link); }
  catch (e) { if (process.platform !== 'win32') throw e; ctx.skip('no right to create links'); }
}
