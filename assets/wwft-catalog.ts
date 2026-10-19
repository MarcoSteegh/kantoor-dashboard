/**
 * Catalogus van stappen, risicofactoren en labels, plus de zuivere afleidingen
 * die daaruit volgen (geen I/O).
 */
import { RiskFactorRegistry } from './wwft-registries.js';
import { riskAssessmentEngine } from './wwft-workflow-engine.js';
import { rulesetEngine } from './wwft-ruleset-engine.js';
import type {
  WwftDossierStatus,
  WwftRiskClass,
  WwftRiskFactor,
  WwftRiskGroup,
  WwftStepDef,
  WwftIdentityRole,
  WwftIdentityDocumentType,
  WwftIdentityGender,
  WwftRegulatoryContext,
} from './wwft-types.ts';

/** Labels voor de UBO-determiniestatus (Wwft / AMLR art. 51-60 / art. 57). */
export const WWFT_UBO_STATUS_LABELS: Record<string, string> = {
  NOT_INVESTIGATED: 'Niet onderzocht',
  INFORMATION_MISSING: 'Informatie ontbreekt',
  CONFLICTING_INFORMATION: 'Tegenstrijdige informatie',
  IDENTIFIED: 'Geïdentificeerd',
  CANNOT_BE_ESTABLISHED: 'Niet vast te stellen — senior official aangewezen',
  SENIOR_OFFICIAL_DESIGNATED: 'Senior official aangewezen',
};

/**
 * Juridische basis onder de UBO-determinatie, per toepasselijk regime. De Wwft
 * noemt de UBO in art. 1 lid 1 en werkt de drempel (> 25%) uit in het
 * Uitvoeringsbesluit Wwft 2018; de AMLR kent een eigen hoofdstuk (art. 51-60)
 * met een drempel van minimaal 25%.
 */
export const WWFT_UBO_LEGAL_BASIS: Record<'WWFT' | 'AMLR', string[]> = {
  WWFT: ['Wwft (uiteindelijk belanghebbende, > 25%)'],
  AMLR: ['AMLR Art. 51-53', 'AMLR Art. 57'],
};

export const WWFT_UBO_TYPE_LABELS: Record<string, string> = {
  PERSON: 'Persoon',
  ENTITY: 'Organisatie',
  CONSTRUCTION: 'Constructie (bijv. trust of stichting)',
};

export const WWFT_UBO_CONTROL_LABELS: Record<string, string> = {
  SHARES: 'Aandelen',
  VOTING: 'Stemrecht',
  CONTRACT: 'Contract',
  OTHER: 'Overig',
  INDIRECT: 'Indirect',
};

/** Soort belang op een relatie (KvK-rangorde). */
export const WWFT_UBO_INTEREST_LABELS: Record<string, string> = {
  SHAREHOLDING: 'Aandeelhouderschap',
  VOTING: 'Stemrecht',
  ECONOMIC: 'Economisch belang',
  ENTITLEMENT: 'Gerechtigd tot vermogen',
  FACTUAL: 'Feitelijke zeggenschap',
};

/** Rol van een persoon los van een belang; de KvK-sluitpost. */
export const WWFT_UBO_ROLE_LABELS: Record<string, string> = {
  DIRECTOR: 'Bestuurder',
  PARTNER: 'Vennoot, maat of lid',
  OTHER: 'Overige rol',
};

/**
 * Rechtsvorm-groep conform de KvK-voorlichting over de UBO (G1-G4). De groep
 * bepaalt welke belangsoorten gelden en in welke rangorde; de bron is het
 * `legal_form`-veld van de cliënt.
 */
export type UboLegalFormGroup = 'G1' | 'G2' | 'G3' | 'G4';

const WWFT_UBO_LEGAL_FORM_GROUPS: Record<string, UboLegalFormGroup> = {
  bv: 'G1',
  nv: 'G1',
  stichting: 'G2',
  vof: 'G3',
  cv: 'G3',
  maatschap: 'G3',
  eenmanszaak: 'G3',
  vereniging: 'G4',
  cooperatie: 'G4',
};

/** Puur: rechtsvorm -> KvK-groep, met de meest voorkomende soorten als G1. */
export function uboLegalFormGroup(legalForm: string | null | undefined): UboLegalFormGroup | null {
  const key = (legalForm ?? '').trim().toLowerCase();
  return WWFT_UBO_LEGAL_FORM_GROUPS[key] ?? null;
}

/**
 * Rangorde van belangsoorten per rechtsvorm-groep. Per persoon telt het eerst
 * geldende belang; zodra een belang geldt, zijn de lagere soorten niet meer
 * nodig voor de UBO-vaststelling.
 */
export const WWFT_UBO_INTEREST_RANK: Record<UboLegalFormGroup, string[]> = {
  G1: ['SHAREHOLDING', 'VOTING', 'ECONOMIC', 'FACTUAL'],
  G2: ['ENTITLEMENT', 'VOTING', 'FACTUAL'],
  G3: ['ENTITLEMENT', 'VOTING', 'FACTUAL'],
  G4: ['ENTITLEMENT', 'VOTING', 'FACTUAL'],
};

/**
 * De KvK-sluitpost (pseudo-UBO) bij een rechtsvorm-groep: geldt geen enkel
 * belang, dan zijn dit de personen die als UBO worden aangemerkt. `DIRECTOR`
 * dekt bestuurders, `PARTNER` vennoten, maten en leden.
 */
export const WWFT_UBO_PSEUDO_ROLE: Record<UboLegalFormGroup, 'DIRECTOR' | 'PARTNER'> = {
  G1: 'DIRECTOR',
  G2: 'DIRECTOR',
  G3: 'PARTNER',
  G4: 'DIRECTOR',
};

export const WWFT_IDENTITY_ROLE_LABELS: Record<WwftIdentityRole, string> = {
  CLIENT: 'Cliënt (natuurlijk persoon)',
  REPRESENTATIVE: 'Vertegenwoordiger',
  UBO: 'Uiteindelijk belanghebbende',
  CONTACT: 'Contactpersoon',
};

export const WWFT_IDENTITY_DOCUMENT_TYPE_LABELS: Record<
  WwftIdentityDocumentType,
  string
> = {
  PASSPORT: 'Paspoort',
  ID_CARD: 'Identiteitskaart',
  DRIVERS_LICENSE: 'Rijbewijs',
  RESIDENCE_PERMIT: 'Verblijfsvergunning',
  OTHER: 'Ander identiteitsbewijs',
};

export const WWFT_IDENTITY_GENDER_LABELS: Record<WwftIdentityGender, string> = {
  M: 'Man',
  V: 'Vrouw',
  OVERIG: 'Overig',
  ONBEKEND: 'Onbekend',
};

/**
 * Versie van het kantoorformulier waarop een identificatieregistratie is
 * gebaseerd. De bron van deze datavorm is P1-02, versie 1 februari 2022.
 */
export const WWFT_IDENTITY_SOURCE_FORM = 'P1-02 (1 februari 2022)';

export const WWFT_STEPS: WwftStepDef[] = [
  {
    number: 1,
    title: 'KvK-controle',
    description:
      'Verifieer het KvK-nummer en de actuele inschrijving bij de Kamer van Koophandel. Leg vast waarop de controle is gebaseerd.',
    extraLabel: 'Uitkomst KvK-controle',
    extraPlaceholder:
      'Handelsregisteruittreksel: inschrijving actief, KvK-nummer bevestigd.',
  },
  {
    number: 2,
    title: 'Organogram',
    description:
      'Stel een organogram op van de eigendoms- en zeggenschapsstructuur en wijzigingen daarin.',
    extraLabel: 'Inhoud organogram',
    extraPlaceholder:
      'Structuur en zeggenschap in het kort.',
  },
  {
    number: 3,
    title: 'Tekenbevoegden',
    description:
      'Bepaal wie tekenbevoegd is en controleer de identiteit van alle vertegenwoordigers.',
    amlr: 'AMLR: per tekenbevoegde ook woonadres, nationaliteiten en financiële identiteit (FIN) vastleggen.',
    extraLabel: 'Tekenbevoegdheden',
    extraPlaceholder:
      'Wie tekent alleen en wie samen; de identiteit staat in "Identificatie en verificatie" (rol Vertegenwoordiger).',
  },
  {
    number: 4,
    title: 'UBO\u2019s',
    description:
      'Bepaal wie uiteindelijk eigenaar of feitelijke zeggenschap heeft (vanaf minimaal 25%) en verifieer dit.',
    amlr: 'AMLR: UBO-grens is minimaal 25% (was meer-dan-25%); extra gegevens: woonadres, nationaliteiten en FIN per UBO.',
    extraLabel: 'UBO-bevindingen (aanvullend)',
    extraPlaceholder:
      'De UBO-structuur legt dit gestructureerd vast; hier alleen een toelichting op het overzicht.',
  },
  {
    number: 5,
    title: 'Documenten en vragen',
    description:
      'Haal documenten op (statuten, handelsregisteruittreksel) en stel vragen over het doel en de aard van de zakelijke relatie.',
    extraLabel: 'Documenten en antwoorden',
    extraPlaceholder:
      'Statuten, uittreksel, antwoorden op vragen over doel en aard van de relatie.',
  },
  {
    number: 6,
    title: 'Risico\u2019s beoordelen',
    description:
      'Loop de risico-indicatoren na en bepaal de risicoklasse. Het systeem doet een voorstel; je kunt dat aanpassen.',
    amlr: 'AMLR: vereenvoudigd, standaard of verscherpt cliëntenonderzoek afhankelijk van de risicoklasse.',
    extraLabel: 'Risico-onderbouwing',
    extraPlaceholder:
      'Kernindicatoren die het voorstel onderbouwen, naast de risicolijst.',
  },
  {
    number: 7,
    title: 'Vastlegging en conclusie',
    description:
      'Leg alle bevindingen vast in het dossier, inclusief conclusie en beslissing. Dit is het bewijsmateriaal voor de toezichthouder.',
    extraLabel: 'Onderbouwing',
    extraPlaceholder:
      'Referenties naar de bevindingen die deze conclusie dragen.',
  },
  {
    number: 8,
    title: 'Actueel houden',
    description:
      'Plan de periodieke review. Hoog risico: minimaal eenmaal per jaar, overige relaties: minimaal eenmaal per vijf jaar.',
    amlr: 'AMLR: review-intervallen \u2014 hoog risico minstens 1\u00d7/jaar, overige maximaal 1\u00d7/5 jaar.',
    extraLabel: 'Wat is geactualiseerd',
    extraPlaceholder:
      'Gewijzigd adres, statuten, bestuur; nieuwe KvK-check.',
  },
];

/**
 * Eén vaste, platte opslagmap voor al het WWFT-bewijs in het permanente dossier.
 * Er zijn bewust géén submappen per stap; de stap orden je via de bestandsnaam.
 */
export const WWFT_STORAGE_FOLDER = 'Permanent dossier/P0 - WWFT';

/**
 * Verkorte code die als `reference_folder` in de database wordt opgeslagen
 * (moet binnen de kolombreedte `VARCHAR(10)` passen).
 */
export const WWFT_STORAGE_CODE = 'P0 - WWFT';

export const WWFT_RISK_GROUPS: { key: WwftRiskGroup; label: string }[] = [
  { key: 'integriteit', label: 'Integriteitsrisico\u2019s' },
  { key: 'organisatie', label: 'Organisatie en activiteiten' },
  { key: 'geografisch', label: 'Geografische factoren' },
  { key: 'verlagend', label: 'Omstandigheden die het risico verlagen' },
];

/** Groepering per risicofactorcode voor de weergave in de UI. */
const WWFT_RISK_GROUP_BY_CODE: Record<string, WwftRiskGroup> = {
  pep: 'integriteit',
  sanctie: 'integriteit',
  adverse: 'integriteit',
  toezichthouder: 'integriteit',
  sector: 'organisatie',
  complex: 'organisatie',
  offshore: 'organisatie',
  geldintensief: 'organisatie',
  grensoverschrijdend: 'organisatie',
  hoogrisicoland: 'geografisch',
  'niet-eu': 'geografisch',
  beursgenoteerd: 'verlagend',
  overheidsinstantie: 'verlagend',
  eenvoudige_structuur: 'verlagend',
};

/** Impact (domein) → legacy gewicht voor weergave en suggestie. */
const WWFT_WEIGHT_BY_IMPACT: Record<string, WwftRiskFactor['weight']> = {
  HIGHER: 'hoog',
  NEUTRAL: 'middel',
  LOWER: 'verlagend',
};

/**
 * Risicofactoren afgeleid van RiskFactorRegistry (één bron van waarheid).
 * Groepering en gewicht blijven identiek aan de historische weergave.
 */
export const WWFT_RISK_FACTORS: WwftRiskFactor[] = RiskFactorRegistry.getAll().map((f) => ({
  code: f.code,
  group: WWFT_RISK_GROUP_BY_CODE[f.code] ?? 'organisatie',
  label: f.label,
  weight: WWFT_WEIGHT_BY_IMPACT[f.impact] ?? 'middel',
  description: f.description ?? f.label,
}));

export const WWFT_STATUS_LABELS: Record<WwftDossierStatus, { label: string; cls: string }> = {
  nieuw: { label: 'Nieuw', cls: 'w-status-nieuw' },
  in_onderzoek: { label: 'In onderzoek', cls: 'w-status-onderzoek' },
  goedgekeurd: { label: 'Goedgekeurd', cls: 'w-status-goedgekeurd' },
  geweigerd: { label: 'Geweigerd', cls: 'w-status-geweigerd' },
  verlopen: { label: 'Verlopen', cls: 'w-status-verlopen' },
  herbeoordeling: { label: 'Herbeoordeling', cls: 'w-status-herbeoordeling' },
};

export const WWFT_RISK_LABELS: Record<WwftRiskClass, { label: string; cls: string }> = {
  laag: { label: 'Laag', cls: 'w-risk-laag' },
  normaal: { label: 'Normaal', cls: 'w-risk-normaal' },
  hoog: { label: 'Hoog', cls: 'w-risk-hoog' },
};

/**
 * Een dossier kan zonder risicoklasse bestaan (de server accepteert een lege
 * klasse; dan blijft de jaarlijkse reviewtermijn gelden). De lijst mag daar
 * niet op klappen, dus niet-beoordeeld dossiers krijgen een eigen badge.
 */
export function wwftRiskBadge(riskClass: string | null | undefined): { label: string; cls: string } {
  return WWFT_RISK_LABELS[(riskClass ?? '') as WwftRiskClass]
    ?? { label: 'Niet beoordeeld', cls: 'w-risk-onbekend' };
}

/**
 * Bereken de voorgestelde risicoklasse op basis van de aangevinkte
 * risico-indicatoren. Delegateert naar RiskAssessmentEngine (domeinregels).
 * PEP en adverse media verhogen het profiel niet automatisch: deze leiden
 * tot een verplichte maatregel (Art. 42 resp. intern beleid), niet tot
 * een hogere risicoklasse.
 */
export function suggestRiskClass(factors: string[]): WwftRiskClass {
  const byImpact = new Map<string, WwftRiskFactor['weight']>();
  for (const f of RiskFactorRegistry.getAll()) {
    byImpact.set(f.code, WWFT_WEIGHT_BY_IMPACT[f.impact] ?? 'middel');
  }
  const weighted = factors
    .map((code) => ({ code, weight: byImpact.get(code) ?? ('middel' as const) }))
    .filter((f) => WWFT_RISK_FACTORS.some((rf) => rf.code === f.code));
  const res = riskAssessmentEngine.assess(weighted);
  const toClass: Record<string, WwftRiskClass> = {
    LOW: 'laag',
    STANDARD: 'normaal',
    HIGH: 'hoog',
    UNDETERMINED: 'normaal',
  };
  return toClass[res.profile];
}

export function riskFactorByCode(code: string): WwftRiskFactor | undefined {
  return WWFT_RISK_FACTORS.find((f) => f.code === code);
}

export function regulatoryContextFor(assessmentDate?: string): WwftRegulatoryContext {
  const date = assessmentDate ?? new Date().toISOString().slice(0, 10);
  const { context, pendingReviews } = rulesetEngine.createRegulatoryContext(date);
  return {
    framework: context.framework,
    rulesetVersion: context.applicableRulesetVersion,
    applicableArticles: context.applicableArticles,
    amlrEffectiveDate: rulesetEngine.getAmlrEffectiveDate(),
    pendingReviews,
    transitionRuleVersion: context.transitionRuleVersion,
  };
}
