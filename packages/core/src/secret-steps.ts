/** Moving a secret out of the YAML files: homepage replaces a placeholder by an environment variable or by the content of a file. */
export type SecretPlace = 'env' | 'file';

/** homepage puts the value into quoted YAML as it is; these characters would end or change the text there */
export const canMoveSecret = (value: string): boolean => !/["\\\r\n]/.test(value) && value === value.trim();

/** Name of the variable for a label such as `sonarr key`; `taken` is any text in which it may already be used */
export function secretName(label: string, place: SecretPlace, taken = ''): string {
  const word = label.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_|_$/g, '') || 'SECRET';
  const name = (n: number) => `HOMEPAGE_${place === 'env' ? 'VAR' : 'FILE'}_${word}${n > 1 ? `_${n}` : ''}`;
  /* a variable and a file of the same word would be confusing, and the file on disk has the same name for both */
  const used = (n: number) => new RegExp(`\\{\\{HOMEPAGE_(VAR|FILE)_${word}${n > 1 ? `_${n}` : ''}\\}\\}`).test(taken);
  let n = 1;
  while (used(n)) n++;
  return name(n);
}

export interface SecretStep { where: 'env' | 'compose' | 'shell' | 'value'; text: string }

/** What has to be done on the machine of homepage, ready to copy */
export function secretSteps(name: string, value: string, place: SecretPlace): SecretStep[] {
  if (place === 'env') return [
    { where: 'env', text: `${name}='${value.replace(/'/g, "\\'")}'` },
    { where: 'compose', text: 'services:\n  homepage:\n    env_file: .env' },
  ];
  const file = name.replace(/^HOMEPAGE_FILE_/, '').toLowerCase();
  return [
    /* the command reads the secret, so that it stays out of the history of the shell; printf because a line break at the end of the file would break the YAML */
    { where: 'shell', text: `mkdir -p secrets && read -r k && printf '%s' "$k" > secrets/${file}` },
    { where: 'value', text: value },
    { where: 'compose', text: `services:\n  homepage:\n    environment:\n      ${name}: /run/secrets/${file}\n    secrets:\n      - ${file}\n\nsecrets:\n  ${file}:\n    file: ./secrets/${file}` },
  ];
}
