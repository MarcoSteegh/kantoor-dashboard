import { apiRequest } from './api.ts';
import { API_BASE } from './config.ts';

export type WwftDossierStatus =
  | 'nieuw'
  | 'in_onderzoek'
  | 'goedgekeurd'
  | 'geweigerd'
  | 'verlopen'
  | 'herbeoordeling';

export type WwftRiskClass = 'laag' | 'standaard' | 'hoog';
export type WwftStepStatus = 'open' | 'in_progress' | 'gereed';

export interface WwftStep {
  id?: number;
  step_number: number;
  status: WwftStepStatus;
  completed_by?: number | null;
  completed_at?: string | null;
  reference_folder?: string | null;
  reference_detail?: string | null;
  notes?: string | null;
  data?: Record<string, unknown> | null;
}

export interface WwftDossier {
  id: number;
  client_id: number;
  client_name: string;
  client_number?: string | null;
  dossier_status: WwftDossierStatus;
  risk_class: WwftRiskClass;
  risk_override: boolean;
  risk_reason?: string | null;
  risk_factors: string[];
  kvk_number?: string | null;
  legal_form?: string | null;
  purpose?: string | null;
  conclusion?: string | null;
  decision?: string | null;
  next_review_date?: string | null;
  created_at: string;
  updated_at: string;
  steps_total?: number;
  steps_done?: number;
}

export interface WwftDossierDetail extends WwftDossier {
  steps: WwftStep[];
}

export interface WwftClient {
  id: number;
  name: string;
  client_number?: string | null;
  legal_form?: string | null;
  type?: string | null;
}

export interface WwftStepDef {
  number: number;
  title: string;
  description: string;
  amlr?: string;
}

export const WWFT_STEPS: WwftStepDef[] = [
  {
    number: 1,
    title: 'KvK-controle',
    description:
      'Verifieer het KvK-nummer en de actuele inschrijving bij de Kamer van Koophandel. Leg vast waarop de controle is gebaseerd.',
  },
  {
    number: 2,
    title: 'Organogram',
    description:
      'Stel een organogram op van de eigendoms- en zeggenschapsstructuur en wijzigingen daarin.',
  },
  {
    number: 3,
    title: 'Tekenbevoegden',
    description:
      'Bepaal wie tekenbevoegd is en controleer de identiteit van alle vertegenwoordigers.',
    amlr: 'AMLR: per tekenbevoegde ook woonadres, nationaliteiten en financiële identiteit (FIN) vastleggen.',
  },
  {
    number: 4,
    title: 'UBO\u2019s',
    description:
      'Bepaal wie uiteindelijk eigenaar of feitelijke zeggenschap heeft (vanaf minimaal 25%) en verifieer dit.',
    amlr: 'AMLR: UBO-grens is minimaal 25% (was meer-dan-25%); extra gegevens: woonadres, nationaliteiten en FIN per UBO.',
  },
  {
    number: 5,
    title: 'Documenten en vragen',
    description:
      'Haal documenten op (statuten, handelsregisteruittreksel) en stel vragen over het doel en de aard van de zakelijke relatie.',
  },
  {
    number: 6,
    title: 'Risico\u2019s beoordelen',
    description:
      'Loop de risico-indicatoren na en bepaal de risicoklasse. Het systeem doet een voorstel; u kunt dat aanpassen.',
    amlr: 'AMLR: vereenvoudigd, standaard of verscherpt cliëntenonderzoek afhankelijk van de risicoklasse.',
  },
  {
    number: 7,
    title: 'Vastlegging en conclusie',
    description:
      'Leg alle bevindingen vast in het dossier, inclusief conclusie en beslissing. Dit is het bewijsmateriaal voor de toezichthouder.',
  },
  {
    number: 8,
    title: 'Actueel houden',
    description:
      'Plan de periodieke review. Hoog risico: minimaal eenmaal per jaar, overige relaties: minimaal eenmaal per vijf jaar.',
    amlr: 'AMLR: review-intervallen \u2014 hoog risico minstens 1\u00d7/jaar, overige maximaal 1\u00d7/5 jaar.',
  },
];

/** Submappen onder "Permanent dossier\\P12 - WWFT" in de mappenstructuur. */
export interface WwftFolderDef {
  code: string;
  label: string;
  description: string;
}

export const WWFT_FOLDERS: WwftFolderDef[] = [
  { code: 'T1', label: 'T1 - KvK-controle', description: 'KvK-uittreksel en controlebevindingen' },
  { code: 'T2', label: 'T2 - Organogram', description: 'Organogram en wijzigingen daarin' },
  { code: 'T3', label: 'T3 - Tekenbevoegden', description: 'Identiteitsgegevens en machtigingen van tekenbevoegden' },
  { code: 'T4', label: 'T4 - UBO\u2019s', description: 'UBO-gegevens, uittreksel en verklaringen' },
  { code: 'T5', label: 'T5 - Documenten en vragen', description: 'Statuten, vragen en correspondentie' },
  { code: 'T6', label: 'T6 - Risico\u2019s', description: 'Risicoanalyse en onderbouwing risicoklasse' },
  { code: 'T7', label: 'T7 - Dossier en conclusie', description: 'Conclusie, beslissing en vastlegging' },
  { code: 'T8', label: 'T8 - Reviews', description: 'Periodieke herbeoordelingen en reviewmomenten' },
  { code: 'anders', label: 'Anders', description: 'Eigen keuze binnen of buiten het WWFT-dossier' },
];

export type WwftRiskGroup = 'integriteit' | 'organisatie' | 'geografisch' | 'verlagend';

export interface WwftRiskFactor {
  code: string;
  group: WwftRiskGroup;
  label: string;
  weight: 'hoog' | 'middel' | 'verlagend';
  description?: string;
}

export const WWFT_RISK_GROUPS: { key: WwftRiskGroup; label: string }[] = [
  { key: 'integriteit', label: 'Integriteitsrisico\u2019s' },
  { key: 'organisatie', label: 'Organisatie en activiteiten' },
  { key: 'geografisch', label: 'Geografische factoren' },
  { key: 'verlagend', label: 'Verlagende omstandigheden' },
];

export const WWFT_RISK_FACTORS: WwftRiskFactor[] = [
  { code: 'pep', group: 'integriteit', weight: 'hoog', label: 'Klant of UBO is een Politiek Prominent Persoon (PEP)' },
  { code: 'sanctie', group: 'integriteit', weight: 'hoog', label: 'Klant of UBO staat op een sanctielijst' },
  { code: 'adverse', group: 'integriteit', weight: 'hoog', label: 'Negatieve berichtgeving over klant of betrokken personen' },
  { code: 'toezichthouder', group: 'integriteit', weight: 'hoog', label: 'Eerdere maatregelen van toezichthouder of opsporingsinstanties' },
  { code: 'sector', group: 'organisatie', weight: 'hoog', label: 'Activiteit in een hoog-risicosector (bijv. crypto, kansspelen, contant vastgoed)' },
  { code: 'complex', group: 'organisatie', weight: 'hoog', label: 'Complexe eigendoms- of zeggenschapsstructuur zonder economische grond' },
  { code: 'offshore', group: 'organisatie', weight: 'hoog', label: 'Betrokkenheid van offshore of niet-transparante jurisdicties' },
  { code: 'geldintensief', group: 'organisatie', weight: 'middel', label: 'Contant- of geldintensieve bedrijfsvoering' },
  { code: 'grensoverschrijdend', group: 'organisatie', weight: 'middel', label: 'Veel grensoverschrijdende transacties' },
  { code: 'hoogrisicoland', group: 'geografisch', weight: 'hoog', label: 'Betrokkenheid bij een hoog-risicoland of -gebied (FATF-lijst)' },
  { code: 'niet-eu', group: 'geografisch', weight: 'middel', label: 'Eigenaar of UBO woonachtig buiten de EER' },
  { code: 'beursgenoteerd', group: 'verlagend', weight: 'verlagend', label: 'Beursgenoteerde onderneming met verplichte openbaarmaking' },
  { code: 'overheidsinstantie', group: 'verlagend', weight: 'verlagend', label: 'Overheidsinstantie in een EU/EER-lidstaat' },
  { code: 'eenvoudige_structuur', group: 'verlagend', weight: 'verlagend', label: 'Eenvoudige structuur: directe eigendom zonder indicatoren' },
];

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
  standaard: { label: 'Standaard', cls: 'w-risk-standaard' },
  hoog: { label: 'Hoog', cls: 'w-risk-hoog' },
};

/**
 * Bereken de voorgestelde risicoklasse op basis van de aangevinkte
 * risico-indicatoren. Een hoog-gewicht indicator leidt altijd tot "hoog";
 * zonder indicatoren blijft de klasse "standaard".
 */
export function suggestRiskClass(factors: string[]): WwftRiskClass {
  const set = new Set(factors);
  const has = (weight: WwftRiskFactor['weight']): boolean =>
    WWFT_RISK_FACTORS.some((f) => f.weight === weight && set.has(f.code));
  if (has('hoog')) return 'hoog';
  if (has('middel')) return 'standaard';
  if (has('verlagend')) return 'laag';
  return 'standaard';
}

export function riskFactorByCode(code: string): WwftRiskFactor | undefined {
  return WWFT_RISK_FACTORS.find((f) => f.code === code);
}

export async function fetchWwftDossiers(status?: string): Promise<WwftDossier[]> {
  const params = new URLSearchParams({ action: 'list' });
  if (status) params.set('status', status);
  const res = await apiRequest<WwftDossier[]>('GET', `${API_BASE}/api/wwft.php?${params.toString()}`);
  return res.data || [];
}

export async function fetchWwftClients(): Promise<WwftClient[]> {
  const params = new URLSearchParams({ action: 'clients' });
  const res = await apiRequest<WwftClient[]>('GET', `${API_BASE}/api/wwft.php?${params.toString()}`);
  return res.data || [];
}

export interface WwftSimplicateInfo {
  kvk_number: string | null;
  legal_form: string | null;
}

/** Haal KvK-nummer en rechtsvorm van een klant uit Simplicate (voor invullen bij aanmaken). */
export async function fetchWwftSimplicateInfo(
  clientId: number,
): Promise<WwftSimplicateInfo> {
  const params = new URLSearchParams({ action: 'simplicate', client_id: String(clientId) });
  const res = await apiRequest<WwftSimplicateInfo>(
    'GET',
    `${API_BASE}/api/wwft.php?${params.toString()}`,
  );
  return res.data ?? { kvk_number: null, legal_form: null };
}

export async function fetchWwftDossier(id: number): Promise<WwftDossierDetail | null> {
  const params = new URLSearchParams({ action: 'detail', id: String(id) });
  const res = await apiRequest<WwftDossierDetail | undefined>(
    'GET',
    `${API_BASE}/api/wwft.php?${params.toString()}`,
  );
  return res.data ?? null;
}

export async function createWwftDossier(
  clientId: number,
  prefill?: { kvk_number?: string | null; legal_form?: string | null },
): Promise<number | null> {
  const body: Record<string, unknown> = { action: 'create', client_id: clientId };
  if (prefill) {
    const kvk = prefill.kvk_number?.trim() ?? '';
    const legalForm = prefill.legal_form?.trim() ?? '';
    if (kvk !== '') body.kvk_number = kvk;
    if (legalForm !== '') body.legal_form = legalForm;
  }
  const res = await apiRequest<{ id?: number }>('POST', `${API_BASE}/api/wwft.php`, body);
  return res.data?.id ?? null;
}

export interface WwftDossierPayload {
  dossier_status?: WwftDossierStatus;
  risk_class?: WwftRiskClass;
  risk_override?: boolean;
  risk_reason?: string | null;
  risk_factors?: string[];
  kvk_number?: string | null;
  legal_form?: string | null;
  purpose?: string | null;
  conclusion?: string | null;
  decision?: string | null;
  next_review_date?: string | null;
  steps?: WwftStep[];
}

export async function updateWwftDossier(
  id: number,
  payload: WwftDossierPayload,
): Promise<void> {
  await apiRequest('PUT', `${API_BASE}/api/wwft.php?id=${id}`, payload as Record<string, unknown>);
}

export async function deleteWwftDossier(id: number): Promise<void> {
  await apiRequest('DELETE', `${API_BASE}/api/wwft.php?id=${id}`);
}

/** Openbaar event na het opslaan of verwijderen van een dossier. */
export function notifyWwftChanged(): void {
  window.dispatchEvent(new CustomEvent('wwft-dossiers-updated'));
}

/**
 * Initialiseer de WWFT/AMLR-view. Idempotent: bij een herhaald bezoek
 * wordt het component niet opnieuw toegevoegd.
 */
export function initWwft(): void {
  const view = document.getElementById('view-wwft');
  if (!view || view.querySelector('kc-wwft-overview')) return;
  const host = view.querySelector<HTMLElement>('#wwft-host') ?? view;
  host.appendChild(document.createElement('kc-wwft-overview'));
}