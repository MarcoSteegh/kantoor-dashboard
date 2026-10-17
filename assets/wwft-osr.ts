export type WwftOsrSubjectType = 'CLIENT' | 'UBO' | 'AUTHORIZED_PERSON';

export type WwftOsrCategoryKey =
  | 'identiteit'
  | 'financieel'
  | 'strafrechtelijk'
  | 'insolventie'
  | 'toezicht'
  | 'internationaal';

export type WwftOsrOutcome = 'PENDING' | 'CLEAR' | 'INCONCLUSIVE' | 'HIT';

export interface WwftOsrSubject {
  type: WwftOsrSubjectType;
  id: string;
  label: string;
  city?: string | null;
  kvkNumber?: string | null;
  birthYear?: string | null;
}

export interface WwftOsrCategory {
  key: WwftOsrCategoryKey;
  label: string;
  keywords: string[];
}

export interface WwftOsrQueryTemplate {
  id: string;
  category: WwftOsrCategoryKey;
  label: string;
  query: string;
}

export interface WwftOsrHit {
  id?: number;
  dossierId: number;
  subjectType: WwftOsrSubjectType;
  subjectId: string;
  subjectLabel: string;
  category: WwftOsrCategoryKey;
  query: string;
  sourceName: string;
  url: string | null;
  title: string | null;
  foundAt: string | null;
  foundByName: string;
  identityMatch: '' | 'exact' | 'waarschijnlijk' | 'niet_hetzelfde';
  sourceType: '' | 'officieel' | 'nieuws' | 'sociaal' | 'onbekend';
  sourceReliability: '' | 'A' | 'B' | 'C' | 'D';
  wwftRelevance: '' | 'relevant' | 'niet_relevant';
  relevanceNote: string | null;
  riskFactorCategory: '' | 'integriteit';
  outcome: WwftOsrOutcome;
  confirmedBy: number | null;
  confirmedAt: string | null;
}

export interface WwftOsrResearch {
  id?: number;
  dossierId: number;
  status: 'NOT_STARTED' | 'IN_PROGRESS' | 'CLEAR' | 'HIT' | 'INCONCLUSIVE' | 'NOT_APPLICABLE';
  nextSearchAt: string | null;
  lastRunAt: string | null;
  lastRunBy: string | null;
  reviewedBy: number | null;
  reviewedAt: string | null;
  hits: WwftOsrHit[];
  researchLog: WwftOsrSearchLogEntry[];
}

/**
 * Uitkomst die de medewerker bij het registreren van een uitgevoerde
 * zoekopdracht vastlegt: niets gevonden, of een bevinding die daarna in het
 * bevindingformulier wordt uitgewerkt. Oudere logregels zonder uitkomst
 * blijven geldig en tonen een terugvaltekst.
 */
export type WwftOsrSearchOutcome = 'NO_HIT' | 'HIT_PENDING';

export interface WwftOsrSearchLogEntry {
  at: string;
  by: number;
  byName: string | null;
  entry: {
    subjectType: string;
    subjectId: string;
    subjectLabel: string;
    category: string;
    query: string;
    outcome?: string;
    /** Zoekmachine; ontbreekt bij oudere regels, die altijd Google-regels zijn. */
    engine?: string;
  };
}

export const OSR_SEARCH_OUTCOME_LABELS: Record<WwftOsrSearchOutcome, string> = {
  NO_HIT: 'Geen bevinding',
  HIT_PENDING: 'Bevinding volgt — hieronder vastleggen',
};

/**
 * Jongste logregel voor één subject/categorie-combinatie en zoekmachine, of
 * null als die zoekopdracht nog nooit is geregistreerd. Oudere regels zonder
 * engine tellen als Google-regels. Het logboek is append-only, dus achteraan
 * zoeken volstaat.
 */
export function latestOsrSearchFor(
  log: WwftOsrSearchLogEntry[],
  subjectType: string,
  subjectId: string,
  category: string,
  engine = 'google',
): WwftOsrSearchLogEntry | null {
  for (let i = log.length - 1; i >= 0; i--) {
    const row = log[i];
    if (
      row.entry.subjectType === subjectType &&
      row.entry.subjectId === subjectId &&
      row.entry.category === category &&
      (row.entry.engine ?? 'google') === engine
    ) {
      return row;
    }
  }
  return null;
}

/**
 * Jongste OpenSanctions-registratie voor één subject (subject-breed, zonder
 * categorie), of null als er nog geen is. Alleen regels met expliciet de
 * OpenSanctions-engine tellen mee.
 */
export function latestOsrSubjectSearch(
  log: WwftOsrSearchLogEntry[],
  subjectType: string,
  subjectId: string,
): WwftOsrSearchLogEntry | null {
  for (let i = log.length - 1; i >= 0; i--) {
    const row = log[i];
    if (
      row.entry.subjectType === subjectType &&
      row.entry.subjectId === subjectId &&
      row.entry.engine === 'opensanctions'
    ) {
      return row;
    }
  }
  return null;
}

export const OSR_SUBJECT_LABELS: Record<WwftOsrSubjectType, string> = {
  CLIENT: 'Cliënt',
  UBO: 'UBO',
  AUTHORIZED_PERSON: 'Gevolmachtigde',
};

export const OSR_STATUS_LABELS: Record<WwftOsrResearch['status'], { label: string; cls: string }> = {
  NOT_STARTED: { label: 'Niet gestart', cls: 'w-osr-not-started' },
  IN_PROGRESS: { label: 'In onderzoek', cls: 'w-osr-in-progress' },
  CLEAR: { label: 'Geen bevindingen', cls: 'w-osr-clear' },
  HIT: { label: 'Bevindingen', cls: 'w-osr-hit' },
  INCONCLUSIVE: { label: 'Onbeslist', cls: 'w-osr-inconclusive' },
  NOT_APPLICABLE: { label: 'Niet van toepassing', cls: 'w-osr-na' },
};

export const OSR_OUTCOME_LABELS: Record<WwftOsrOutcome, { label: string; cls: string }> = {
  PENDING: { label: 'Te beoordelen', cls: 'w-osr-hit-pending' },
  CLEAR: { label: 'CLEAR (false positive)', cls: 'w-osr-hit-clear' },
  INCONCLUSIVE: { label: 'Onbeslist', cls: 'w-osr-hit-inconclusive' },
  HIT: { label: 'Bevinding', cls: 'w-osr-hit-hit' },
};

export const OSR_IDENTITY_MATCH_LABELS: Record<WwftOsrHit['identityMatch'], string> = {
  '': '',
  exact: 'Exact (zelfde persoon/entiteit)',
  waarschijnlijk: 'Waarschijnlijk (naamgenoot/afwijkende details)',
  niet_hetzelfde: 'Niet hetzelfde (false positive)',
};

export const OSR_SOURCE_TYPE_LABELS: Record<WwftOsrHit['sourceType'], string> = {
  '': '',
  officieel: 'Officieel (register, overheidsbron)',
  nieuws: 'Nieuws/media',
  sociaal: 'Sociaal/onbetrouwbaar',
  onbekend: 'Onbekend',
};

export const OSR_SOURCE_RELIABILITY_LABELS: Record<WwftOsrHit['sourceReliability'], string> = {
  '': '',
  A: 'A — officieel register / uitspraak',
  B: 'B — betrouwbare media',
  C: 'C — niet verifieerbaar',
  D: 'D — onbetrouwbaar',
};

export const OSR_RELEVANCE_LABELS: Record<WwftOsrHit['wwftRelevance'], string> = {
  '': '',
  relevant: 'Relevant voor risicobeoordeling',
  niet_relevant: 'Niet relevant (buiten scope)',
};

export const OSR_CATEGORIES: WwftOsrCategory[] = [
  {
    key: 'identiteit',
    label: 'Identiteit/fraude',
    keywords: ['identiteitsfraude', 'valse documenten', 'verkeerde identiteit'],
  },
  {
    key: 'financieel',
    label: 'Financieel-economische criminaliteit',
    keywords: ['fraude', 'corruptie', 'oplichting', 'witwassen', 'verduistering', 'belastingfraude', 'omkoping'],
  },
  {
    key: 'strafrechtelijk',
    label: 'Strafrechtelijk',
    keywords: ['veroordeling', 'veroordeeld', 'strafzaak', 'strafrechtelijk onderzoek', 'politie', 'verdachte', 'OM', 'rechtbank', 'celstraf'],
  },
  {
    key: 'insolventie',
    label: 'Insolventie',
    keywords: ['faillissement', 'surseance', 'curatoren', 'schuldsanering'],
  },
  {
    key: 'toezicht',
    label: 'Toezicht/regelgeving',
    keywords: ['AFM', 'DNB', 'bestuursverbod', 'FIOD', 'uitschrijving KvK'],
  },
  {
    key: 'internationaal',
    label: 'Internationale vermeldingen',
    keywords: ['sanctielijst', 'PEP', 'OFAC', 'internationale media'],
  },
];

export const OSR_CATEGORY_LABELS: Record<WwftOsrCategoryKey, string> = Object.fromEntries(
  OSR_CATEGORIES.map((c) => [c.key, c.label]),
) as Record<WwftOsrCategoryKey, string>;

export function osrCategoryByKey(key: WwftOsrCategoryKey): WwftOsrCategory {
  const category = OSR_CATEGORIES.find((c) => c.key === key);
  return category ?? OSR_CATEGORIES[0];
}

function subjectCoreTerms(subject: WwftOsrSubject): string[] {
  const terms: string[] = [];
  const name = subject.label.trim();
  if (name !== '') terms.push(`"${name}"`);
  if (subject.birthYear && subject.birthYear.trim() !== '') terms.push(`~${subject.birthYear.trim()}`);
  if (subject.city && subject.city.trim() !== '') terms.push(subject.city.trim());
  if (subject.kvkNumber && subject.kvkNumber.trim() !== '') terms.push(subject.kvkNumber.trim());
  return terms;
}

export function buildOsrQuery(subject: WwftOsrSubject, categoryKey: WwftOsrCategoryKey): string {
  const category = osrCategoryByKey(categoryKey);
  const core = subjectCoreTerms(subject);
  const keywords = category.keywords.join(' OR ');
  const parts = [...core];
  parts.push(`(${keywords})`);
  return parts.join('  ');
}

export function buildOsrQueries(subject: WwftOsrSubject, categoryKeys: WwftOsrCategoryKey[]): WwftOsrQueryTemplate[] {
  return categoryKeys.map((key) => ({
    id: `${subject.type.toLowerCase()}-${key}`,
    category: key,
    label: osrCategoryByKey(key).label,
    query: buildOsrQuery(subject, key),
  }));
}

export type OsrSearchEngine = 'google' | 'opensanctions';

export const OSR_SEARCH_ENGINE_LABELS: Record<OsrSearchEngine, string> = {
  google: 'Google',
  opensanctions: 'OpenSanctions',
};

/**
 * Bouw een deep-link naar een zoekmachine/bron met de al opgestelde query.
 * Dit opent enkel de zoekopdracht in een nieuw tabblad — er wordt niets
 * gescrapet of geautomatiseerd opgehaald; de medewerker beoordeelt zelf.
 */
export function osrSearchUrl(engine: OsrSearchEngine, query: string): string {
  const q = encodeURIComponent(query.trim());
  switch (engine) {
    case 'opensanctions':
      return `https://www.opensanctions.org/search/?q=${q}`;
    case 'google':
    default:
      return `https://www.google.com/search?q=${q}`;
  }
}