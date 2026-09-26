export const VALID_MODES = [
  'dashboard',
  'dossiers',
  'planning',
  'credentials',
  'mappenstructuur',
  'templates',
  'ai',
  'wwft',
] as const;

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

/**
 * Moet een hashchange daadwerkelijk worden toegepast? Wanneer de hash al
 * overeenkomt met de huidige toestand is het de echo van onze eigen
 * updateHash() en moeten we niets doen. Zonder deze guard zou switchMode()
 * een verborgen (oudere) sub-tab opnieuw activeren — waardoor bij
 * Mappenstructuur/Modellenbank de verkeerde weergave verschijnt — en zou het
 * heen-en-weer tussen eerste sub-tab en gekozen sub-tab oneindig doorgaan.
 */
export function shouldApplyHash(
  mode: string,
  tab: string,
  currentMode: string,
  currentViewId: string,
): boolean {
  if (!isValidMode(mode)) return false;
  return !(mode === currentMode && tab === currentViewId);
}
