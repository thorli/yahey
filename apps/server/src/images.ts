/** Largest picture that can be uploaded */
export const MAX_IMAGE = 10 * 1024 * 1024;

const TYPES: Record<string, { mime: string; magic: (d: Buffer) => boolean }> = {
  png: { mime: 'image/png', magic: (d) => d.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  jpg: { mime: 'image/jpeg', magic: (d) => d.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])) },
  webp: { mime: 'image/webp', magic: (d) => d.toString('latin1', 0, 4) === 'RIFF' && d.toString('latin1', 8, 12) === 'WEBP' },
  gif: { mime: 'image/gif', magic: (d) => /^GIF8[79]a/.test(d.toString('latin1', 0, 6)) },
  ico: { mime: 'image/x-icon', magic: (d) => d.subarray(0, 4).equals(Buffer.from([0, 0, 1, 0])) },
  svg: { mime: 'image/svg+xml', magic: (d) => /^\uFEFF?\s*</.test(d.toString('utf8', 0, 64)) && d.includes('<svg') },
};
const typeOf = (name: string) => TYPES[name.slice(name.lastIndexOf('.') + 1).toLowerCase().replace('jpeg', 'jpg')];

export const mimeOf = (name: string): string => typeOf(name).mime;
/** Does the content begin the way the file name says? */
export const matchesType = (name: string, data: Buffer): boolean => typeOf(name).magic(data);
