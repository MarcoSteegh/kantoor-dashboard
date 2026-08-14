export const VALID_MODES = ['dashboard', 'dossiers', 'planning', 'credentials', 'mappenstructuur', 'templates'] as const;

export function parseHash(hash: string): { mode: string; tab: string } {
  const clean = hash.replace(/^#\/?/, '');
  const parts = clean.split('/');
  return { mode: parts[0] || '', tab: parts[1] || '' };
}

export function buildHash(mode: string, tab: string): string {
  return `#/${mode}/${tab}`;
}

export function isValidMode(mode: string): boolean {
  return (VALID_MODES as readonly string[]).includes(mode);
}
