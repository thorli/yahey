/**
 * Interface to the homepage config folder. The editor only knows this interface; how the files are reached
 * (locally mounted, SSH/SFTP, later an agent) lives in the respective connector.
 */

/** Files the editor may read and write. Everything else in the folder stays untouched and invisible. */
export const CONFIG_FILES = [
  'services.yaml', 'bookmarks.yaml', 'widgets.yaml', 'settings.yaml', 'docker.yaml',
  'proxmox.yaml', 'kubernetes.yaml', 'custom.css', 'custom.js',
] as const;
/** Where homepage writes its log unless `logpath` or LOG_TARGETS say otherwise */
export const HOMEPAGE_LOG = 'logs/homepage.log';

export type ConfigFileName = (typeof CONFIG_FILES)[number];

export const isConfigFileName = (name: unknown): name is ConfigFileName =>
  typeof name === 'string' && (CONFIG_FILES as readonly string[]).includes(name);

export interface FileInfo {
  name: ConfigFileName;
  size: number;
  /** Modification time in milliseconds since 1970 */
  mtimeMs: number;
  /** SHA-256 of the content, hexadecimal; detects external changes */
  hash: string;
}

export interface DirEntry {
  name: string;
  /** full path, as listDir expects it */
  path: string;
  /** whether the folder contains files the editor knows (hint for the folder picker) */
  looksLikeConfig: boolean;
}

export interface ConnectionTestResult {
  ok: boolean;
  /** Message key plus parameters, translated by the UI */
  checks: Array<{ id: 'connect' | 'hostkey' | 'auth' | 'exists' | 'readable' | 'writable' | 'replace' | 'files'; ok: boolean; detail?: string }>;
  files: ConfigFileName[];
}

/** Picture folders of homepage: `icons` is served as /icons/…, `images` as /images/… */
export const IMAGE_KINDS = ['icons', 'images'] as const;
export type ImageKind = (typeof IMAGE_KINDS)[number];

/** Where homepage's picture folders belong: next to a config folder called `config`, inside one of any other name */
export const imageDirsFor = (configDir: string): Record<ImageKind, string> => {
  const base = configDir.replace(/\/+$/, '').replace(/\/config$/, '');
  return { icons: `${base}/icons`, images: `${base}/images` };
};

/** File names of pictures the editor lists, shows and writes. Not possible: hidden files, paths and characters with a meaning in addresses or on Windows */
export const isImageName = (name: unknown): name is string =>
  typeof name === 'string' && /^[^\u0000-\u001f\\/:*?\"<>|%#.\s][^\u0000-\u001f\\/:*?\"<>|%#]{0,150}\.(png|jpe?g|webp|gif|svg|ico)$/i.test(name);

/** Which folder on which machine: with another user or key it is still the same one */
export const placeOf = (c: { type: 'local'; dir: string } | { type: 'ssh'; host: string; port: number; dir: string }): string =>
  JSON.stringify(c.type === 'ssh' ? [c.host, c.port, c.dir] : [c.dir]);

export interface ConfigStore {
  /** Checks reachability, read and write permissions and whether files can be replaced atomically (bind mounts of single files fail at that). */
  test(): Promise<ConnectionTestResult>;
  /** Subfolders of a directory for the folder picker. */
  listDir(path: string): Promise<DirEntry[]>;
  read(name: ConfigFileName): Promise<{ info: FileInfo; text: string } | null>;
  /** Write atomically: temporary file in the target folder, take over owner and permissions of the old file, then rename. */
  write(name: ConfigFileName, text: string): Promise<FileInfo>;
  /** Delete a file (only names from the list). Returns false if it did not exist. Needed for restoring and rolling back. */
  remove(name: ConfigFileName): Promise<boolean>;
  /** Names of the pictures in one of homepage's picture folders */
  listImages(dir: string): Promise<string[]>;
  readImage(dir: string, name: string): Promise<Uint8Array | null>;
  /** Write a picture atomically. Without `overwrite` an existing one stays, the result is then false. */
  writeImage(dir: string, name: string, data: Uint8Array, overwrite: boolean): Promise<boolean>;
  /** Delete a picture. Returns false if it did not exist. */
  removeImage(dir: string, name: string): Promise<boolean>;
  /** The last `max` bytes of homepage's own log in the config folder; null if there is none. Only this one file, nothing is written. */
  readLogTail(max: number): Promise<string | null>;
  /** Release the connection (for SSH); local connectors do not need this. */
  close?(): void;
}
