/**
 * API-service voor het WWFT/AMLR-dossier: alle communicatie met wwft.php.
 */
import { apiRequest } from './api.ts';
import { API_BASE } from './config.ts';
import type { WwftOsrHit, WwftOsrResearch, WwftOsrSearchLogEntry } from './wwft-osr.ts';
import type {
  WwftAuditTrailEntry,
  WwftCddFailure,
  WwftClient,
  WwftDossier,
  WwftDossierDetail,
  WwftDossierPayload,
  WwftIdentityVerification,
  WwftMandatoryMeasure,
  WwftOfficeCompliance,
  WwftOfficeDocument,
  WwftPurgeResult,  WwftPurgeScope,
  WwftRetentionOverview,
  WwftRiskFactorRecord,
  WwftScreeningFinding,
  WwftSimplicateInfo,
  WwftStaffCompliance,
  WwftStoredRegulatoryContext,
  WwftStoredUboStructure,
  WwftSuspicion,
  WwftUboEdge,
  WwftUboNode,
  WwftUboRegisterCheck,
  WwftMonitoringSignal,
} from './wwft-types.ts';

export async function fetchWwftDossiers(
  status?: string,
  page = 1,
  pageSize = 50,
): Promise<{ data: WwftDossier[]; pagination: { page: number; page_size: number; total: number; total_pages: number } }> {
  const params = new URLSearchParams({ action: 'list' });
  if (status) params.set('status', status);
  params.set('page', String(page));
  params.set('page_size', String(pageSize));
  const res = await apiRequest<{ data: WwftDossier[]; pagination: { page: number; page_size: number; total: number; total_pages: number } }>(
    'GET',
    `${API_BASE}/api/wwft.php?${params.toString()}`,
  );
  return res.data || { data: [], pagination: { page: 1, page_size: 50, total: 0, total_pages: 0 } };
}

export async function fetchWwftClients(): Promise<WwftClient[]> {
  const params = new URLSearchParams({ action: 'clients' });
  const res = await apiRequest<WwftClient[]>('GET', `${API_BASE}/api/wwft.php?${params.toString()}`);
  return res.data || [];
}

export async function fetchWwftUsers(): Promise<Array<{ id: number; name: string }>> {
  const params = new URLSearchParams({ action: 'users' });
  const res = await apiRequest<Array<{ id: number; name: string }>>('GET', `${API_BASE}/api/wwft.php?${params.toString()}`);
  return res.data || [];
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
  const raw = (res.data ?? {}) as Record<string, unknown>;
  const text = (value: unknown): string | null => {
    const trimmed = String(value ?? '').trim();
    return trimmed === '' ? null : trimmed;
  };
  return {
    kvk_number: text(raw.kvk_number),
    legal_form: text(raw.legal_form),
    statutory_name: text(raw.statutory_name),
    trade_name: text(raw.trade_name),
    entity_address_line: text(raw.entity_address_line),
    entity_postal_code: text(raw.entity_postal_code),
    entity_city: text(raw.entity_city),
    entity_country: text(raw.entity_country),
  };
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
  prefill?: {
    kvk_number?: string | null;
    legal_form?: string | null;
    statutory_name?: string | null;
    trade_name?: string | null;
    entity_address_line?: string | null;
    entity_postal_code?: string | null;
    entity_city?: string | null;
    entity_country?: string | null;
    entity_data_source?: string | null;
  },
): Promise<number | null> {
  const body: Record<string, unknown> = { action: 'create', client_id: clientId };
  if (prefill) {
    const kvk = prefill.kvk_number?.trim() ?? '';
    const legalForm = prefill.legal_form?.trim() ?? '';
    if (kvk !== '') body.kvk_number = kvk;
    if (legalForm !== '') body.legal_form = legalForm;
    const entityKeys = [
      'statutory_name',
      'trade_name',
      'entity_address_line',
      'entity_postal_code',
      'entity_city',
      'entity_country',
    ] as const;
    let hasEntity = false;
    for (const key of entityKeys) {
      const value = prefill[key]?.trim() ?? '';
      if (value === '') continue;
      body[key] = value;
      hasEntity = true;
    }
    // Herkomst vastleggen: deze waarden komen uit geverifieerde Simplicate-data.
    if (hasEntity) body.entity_data_source = (prefill.entity_data_source ?? 'Simplicate').trim() || 'Simplicate';
  }
  const res = await apiRequest<{ id?: number }>('POST', `${API_BASE}/api/wwft.php`, body);
  return res.data?.id ?? null;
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

export async function saveWwftScreeningFindings(
  dossierId: number,
  findings: WwftScreeningFinding[],
): Promise<void> {
  await apiRequest('POST', `${API_BASE}/api/wwft.php`, {
    action: 'screening_findings',
    dossier_id: dossierId,
    findings,
  });
}

export async function saveWwftCddFailures(
  dossierId: number,
  failures: WwftCddFailure[],
): Promise<void> {
  await apiRequest('POST', `${API_BASE}/api/wwft.php`, {
    action: 'cdd_failures',
    dossier_id: dossierId,
    failures,
  });
}

export async function saveWwftMandatoryMeasures(
  dossierId: number,
  measures: WwftMandatoryMeasure[],
): Promise<void> {
  await apiRequest('POST', `${API_BASE}/api/wwft.php`, {
    action: 'mandatory_measures',
    dossier_id: dossierId,
    measures,
  });
}

export async function approveWwftSeniorMeasure(
  dossierId: number,
  measureId: string,
  approvalNote: string,
): Promise<void> {
  await apiRequest('POST', `${API_BASE}/api/wwft.php`, {
    action: 'senior_approval',
    dossier_id: dossierId,
    measure_id: measureId,
    approval_note: approvalNote,
  });
}

/**
 * Vervangt de volledige lijst van geïdentificeerde natuurlijke personen. Dit is
 * een vervangende opslag: de lijst die hierbij hoort, is daarna de lijst van
 * het dossier. `personKey` van een bestaande registratie blijft ongewijzigd
 * meegestuurd, zodat de vastgelegde identificator behouden blijft.
 */
export async function saveWwftIdentityVerifications(
  dossierId: number,
  persons: WwftIdentityVerification[],
): Promise<void> {
  await apiRequest('POST', `${API_BASE}/api/wwft.php`, {
    action: 'identity_verifications',
    dossier_id: dossierId,
    persons: persons.map((person) => {
      // documentExpired is een afgeleid veld van de server en wordt nooit
      // meegestuurd; anders zou de client de vastlegging kunnen overschrijven
      // met een eigen berekening. Idem sourceForm/sourceFormVersion: het
      // bronformulier is server-canoniek, net als identifiedBy.
      const {
        documentExpired: _ignored,
        id: _ignoredId,
        identifiedBy: _ignoredBy,
        sourceForm: _ignoredForm,
        sourceFormVersion: _ignoredFormVersion,
        ...rest
      } = person;
      return rest;
    }),
  });
}

/** Sla risicofactoren op in de registry-backed wwft_risk_factors-tabel (volledige vervanger). */
export async function saveWwftRiskFactors(
  dossierId: number,
  factors: WwftRiskFactorRecord[],
): Promise<void> {
  await apiRequest('POST', `${API_BASE}/api/wwft.php`, {
    action: 'risk_factors',
    dossier_id: dossierId,
    factors,
  });
}

export async function fetchWwftOsrResearch(
  dossierId: number,
): Promise<{ research: WwftOsrResearch | null; hits: WwftOsrHit[] }> {
  const params = new URLSearchParams({
    action: 'open_source_research',
    dossier_id: String(dossierId),
  });
  const res = await apiRequest<{ research?: Record<string, unknown> | null; hits?: Array<Record<string, unknown>> } | null | undefined>(
    'GET',
    `${API_BASE}/api/wwft.php?${params.toString()}`,
  );
  const data = res.data ?? {};
  const research = data.research;
  const hits = Array.isArray(data.hits) ? data.hits : [];
  return {
    research:
      research && typeof research === 'object'
        ? {
            id: research.id == null ? undefined : Number(research.id),
            dossierId: Number(research.dossierId ?? 0),
            status: String(research.status ?? 'NOT_STARTED') as WwftOsrResearch['status'],
            nextSearchAt: research.nextSearchAt == null ? null : String(research.nextSearchAt),
            lastRunAt: research.lastRunAt == null ? null : String(research.lastRunAt),
            lastRunBy: research.lastRunBy == null ? null : String(research.lastRunBy),
            reviewedBy: research.reviewedBy == null ? null : Number(research.reviewedBy),
            reviewedAt: research.reviewedAt == null ? null : String(research.reviewedAt),
            hits: [],
            researchLog: Array.isArray(research.researchLog)
              ? (research.researchLog.map(normalizeOsrSearchLog).filter((e): e is WwftOsrSearchLogEntry => e !== null))
              : [],
}

        : null,
    hits: hits
      .map(normalizeOsrHit)
      .filter((h): h is WwftOsrHit => h !== null),
  };
}

function normalizeOsrSearchLog(row: unknown): WwftOsrSearchLogEntry | null {
  if (typeof row !== 'object' || row === null) return null;
  const r = row as Record<string, unknown>;
  const entry = r.entry;
  if (typeof entry !== 'object' || entry === null) return null;
  const e = entry as Record<string, unknown>;
  if (typeof r.at !== 'string' || typeof e.subjectId !== 'string' || typeof e.category !== 'string') return null;
  return {
    at: r.at,
    by: typeof r.by === 'number' ? r.by : Number(r.by ?? 0),
    byName: typeof r.byName === 'string' ? r.byName : null,
    entry: {
      subjectType: typeof e.subjectType === 'string' ? e.subjectType : '',
      subjectId: e.subjectId,
      subjectLabel: typeof e.subjectLabel === 'string' ? e.subjectLabel : '',
      category: e.category,
      query: typeof e.query === 'string' ? e.query : '',
      ...(typeof e.outcome === 'string' ? { outcome: e.outcome } : {}),
      ...(typeof e.engine === 'string' ? { engine: e.engine } : {}),
    },
  };
}

function normalizeOsrHit(row: Record<string, unknown>): WwftOsrHit | null {
  const id = row.id == null ? undefined : Number(row.id);
  const category = String(row.category ?? '');
  const validCategories = new Set(['identiteit', 'financieel', 'strafrechtelijk', 'insolventie', 'toezicht', 'internationaal']);
  const validSubjectTypes = new Set(['CLIENT', 'UBO', 'AUTHORIZED_PERSON']);
  const validOutcome = new Set(['PENDING', 'CLEAR', 'INCONCLUSIVE', 'HIT']);
  if (!validCategories.has(category)) return null;
  if (!validSubjectTypes.has(String(row.subjectType ?? ''))) return null;
  if (!validOutcome.has(String(row.outcome ?? 'PENDING'))) return null;
  return {
    id,
    dossierId: Number(row.dossierId ?? 0),
    subjectType: String(row.subjectType ?? '') as WwftOsrHit['subjectType'],
    subjectId: String(row.subjectId ?? ''),
    subjectLabel: String(row.subjectLabel ?? ''),
    category: category as WwftOsrHit['category'],
    query: String(row.query ?? ''),
    sourceName: String(row.sourceName ?? ''),
    url: row.url == null ? null : String(row.url),
    title: row.title == null ? null : String(row.title),
    foundAt: row.foundAt == null ? null : String(row.foundAt),
    foundByName: '',
    identityMatch: (row.identityMatch ?? '') as WwftOsrHit['identityMatch'],
    sourceType: (row.sourceType ?? '') as WwftOsrHit['sourceType'],
    sourceReliability: (row.sourceReliability ?? '') as WwftOsrHit['sourceReliability'],
    wwftRelevance: (row.wwftRelevance ?? '') as WwftOsrHit['wwftRelevance'],
    relevanceNote: row.relevanceNote == null ? null : String(row.relevanceNote),
    riskFactorCategory: (row.riskFactorCategory ?? '') as WwftOsrHit['riskFactorCategory'],
    outcome: (row.outcome ?? 'PENDING') as WwftOsrHit['outcome'],
    confirmedBy: row.confirmed_by == null ? null : Number(row.confirmed_by),
    confirmedAt: row.confirmed_at == null ? null : String(row.confirmed_at),
  };
}

export async function saveWwftOsrResearch(
  dossierId: number,
  status: WwftOsrResearch['status'],
  nextSearchAt: string | null,
  logEntry?: Record<string, unknown>,
): Promise<number> {
  const body: Record<string, unknown> = {
    action: 'open_source_research',
    dossier_id: dossierId,
    status,
    nextSearchAt,
  };
  if (logEntry) body.logEntry = logEntry;
  const res = await apiRequest<{ id?: number }>('POST', `${API_BASE}/api/wwft.php`, body);
  return Number(res.data?.id ?? 0);
}

export async function saveWwftOsrHit(
  dossierId: number,
  hit: WwftOsrHit,
): Promise<number> {
  const res = await apiRequest<{ id?: number }>('POST', `${API_BASE}/api/wwft.php`, {
    action: 'osr_hits',
    dossier_id: dossierId,
    hit,
  });
  return Number(res.data?.id ?? 0);
}

export async function reviewWwftOsrHit(
  dossierId: number,
  hitId: number,
  outcome: 'CLEAR' | 'INCONCLUSIVE' | 'HIT',
): Promise<void> {
  await apiRequest('POST', `${API_BASE}/api/wwft.php`, {
    action: 'osr_review',
    dossier_id: dossierId,
    hit_id: hitId,
    outcome,
  });
}

export async function saveWwftSuspicions(
  dossierId: number,
  suspicions: WwftSuspicion[],
): Promise<void> {
  await apiRequest('POST', `${API_BASE}/api/wwft.php`, {
    action: 'suspicions',
    dossier_id: dossierId,
    suspicions,
  });
}

export async function fetchWwftSuspicions(
  dossierId: number,
): Promise<WwftSuspicion[]> {
  const params = new URLSearchParams({
    action: 'suspicions',
    dossier_id: String(dossierId),
  });
  const res = await apiRequest<Array<Record<string, unknown>> | null | undefined>(
    'GET',
    `${API_BASE}/api/wwft.php?${params.toString()}`,
  );
  if (!Array.isArray(res.data)) return [];
  return res.data.map((row) => ({
    suspicionId: String(row.suspicion_id ?? ''),
    type: String(row.type ?? ''),
    description: '',
    status: String(row.status ?? ''),
    strReportedAt: String(row.str_reported_at ?? ''),
    strReference: String(row.str_reference ?? ''),
    legalBasis: String(row.legal_basis ?? ''),
    trigger: (row.trigger as WwftSuspicion['trigger']) ?? undefined,
    linkedFailureId: (row.linked_failure_id as string | null) ?? null,
    linkedFindingId: (row.linked_finding_id as string | null) ?? null,
  }));
}

export async function saveWwftUboStructure(
  dossierId: number,
  structure: WwftStoredUboStructure,
  clientId?: number,
): Promise<void> {
  await apiRequest('POST', `${API_BASE}/api/wwft.php`, {
    action: 'ubo_structure',
    dossier_id: dossierId,
    client_id: clientId ?? 0,
    nodes: structure.nodes ?? [],
    edges: structure.edges ?? [],
    rootNodeId: structure.rootNodeId ?? '',
    assessment: structure.assessment,
  });
}

/** Haal de opgeslagen UBO-structuur op; null wanneer er nog geen structuur is vastgelegd. */
export async function fetchWwftUboStructure(
  dossierId: number,
): Promise<WwftStoredUboStructure | null> {
  const params = new URLSearchParams({
    action: 'ubo_structure',
    dossier_id: String(dossierId),
  });
  const res = await apiRequest<Record<string, unknown> | null | undefined>(
    'GET',
    `${API_BASE}/api/wwft.php?${params.toString()}`,
  );
  const raw = res.data;
  if (!raw || typeof raw !== 'object') return null;
  const nodes = (raw.nodes_json as WwftUboNode[] | undefined) ?? [];
  const edges = (raw.edges_json as WwftUboEdge[] | undefined) ?? [];
  const determinationStatus = raw.determination_status as string | undefined;
  return {
    nodes: Array.isArray(nodes) ? nodes : [],
    edges: Array.isArray(edges) ? edges : [],
    rootNodeId: (raw.root_node_id as string | undefined) ?? '',
    ...(determinationStatus ? { determinationStatus } : {}),
  };
}

/**
 * UBO-registercontrole ophalen (art. 4 lid 2, 10c). Null als er nog geen
 * controle is vastgelegd.
 */
export async function fetchWwftUboRegisterCheck(
  dossierId: number,
): Promise<WwftUboRegisterCheck | null> {
  const params = new URLSearchParams({
    action: 'ubo_register_check',
    dossier_id: String(dossierId),
  });
  const res = await apiRequest<WwftUboRegisterCheck | null>(
    'GET',
    `${API_BASE}/api/wwft.php?${params.toString()}`,
  );
  return res.data ?? null;
}

/**
 * UBO-registercontrole vastleggen. Vervangt de vorige stand in één transactie
 * met audit. Alleen een medewerker of beheerder; `checked_by` komt uit de sessie.
 */
export async function saveWwftUboRegisterCheck(
  dossierId: number,
  check: WwftUboRegisterCheck,
): Promise<{ id: number }> {
  const res = await apiRequest<{ id?: number }>('POST', `${API_BASE}/api/wwft.php`, {
    action: 'ubo_register_check',
    dossier_id: dossierId,
    ...check,
  });
  return { id: Number(res.data?.id ?? 0) };
}

/**
 * Monitoringsignalen ophalen (art. 3 lid 10/11). Nieuwste eerst.
 */
export async function fetchWwftMonitoringSignals(
  dossierId: number,
): Promise<WwftMonitoringSignal[]> {
  const params = new URLSearchParams({
    action: 'monitoring_signals',
    dossier_id: String(dossierId),
  });
  const res = await apiRequest<WwftMonitoringSignal[] | null>(
    'GET',
    `${API_BASE}/api/wwft.php?${params.toString()}`,
  );
  return Array.isArray(res.data) ? res.data : [];
}

/**
 * Eén monitoringsignaal vastleggen. Signalen worden toegevoegd, niet vervangen.
 * Alleen een medewerker of beheerder; `recorded_by` komt uit de sessie.
 */
export async function saveWwftMonitoringSignal(
  dossierId: number,
  signal: WwftMonitoringSignal,
): Promise<{ id: number }> {
  const res = await apiRequest<{ id?: number }>('POST', `${API_BASE}/api/wwft.php`, {
    action: 'monitoring_signals',
    dossier_id: dossierId,
    ...signal,
  });
  return { id: Number(res.data?.id ?? 0) };
}

/** Haal screening-bevindingen op. */
export async function fetchWwftScreeningFindings(
  dossierId: number,
): Promise<WwftScreeningFinding[]> {
  const params = new URLSearchParams({
    action: 'screening_findings',
    dossier_id: String(dossierId),
  });
  const res = await apiRequest<Array<Record<string, unknown>> | null | undefined>(
    'GET',
    `${API_BASE}/api/wwft.php?${params.toString()}`,
  );
  if (!Array.isArray(res.data)) return [];
  return res.data.map((row) => ({
    findingId: String(row.finding_id ?? ''),
    type: String(row.type ?? ''),
    status: String(row.status ?? ''),
    details: String(row.details ?? ''),
    source: String(row.source ?? ''),
    screenedAt: String(row.screened_at ?? ''),
    screenedBy: Number(row.screened_by ?? 0) || undefined,
    referenceId: row.reference_id == null ? null : String(row.reference_id),
    reviewedAt: String(row.reviewed_at ?? ''),
    reviewedBy: Number(row.reviewed_by ?? 0) || undefined,
    resolution: String(row.resolution ?? ''),
    regulatorySource: String(row.regulatory_source ?? ''),
    legalBasis: String(row.legal_basis ?? ''),
  }));
}

/** Haal CDD-failures op. */
export async function fetchWwftCddFailures(
  dossierId: number,
): Promise<WwftCddFailure[]> {
  const params = new URLSearchParams({
    action: 'cdd_failures',
    dossier_id: String(dossierId),
  });
  const res = await apiRequest<WwftCddFailure[] | null | undefined>(
    'GET',
    `${API_BASE}/api/wwft.php?${params.toString()}`,
  );
  return Array.isArray(res.data) ? res.data : [];
}

/** Haal de vastgelegde identificatie en verificatie op. */
export async function fetchWwftIdentityVerifications(
  dossierId: number,
): Promise<WwftIdentityVerification[]> {
  const params = new URLSearchParams({
    action: 'identity_verifications',
    dossier_id: String(dossierId),
  });
  const res = await apiRequest<WwftIdentityVerification[] | null | undefined>(
    'GET',
    `${API_BASE}/api/wwft.php?${params.toString()}`,
  );
  return Array.isArray(res.data) ? res.data : [];
}

/** Haal verplichte maatregelen op. */
export async function fetchWwftMandatoryMeasures(
  dossierId: number,
): Promise<WwftMandatoryMeasure[]> {
  const params = new URLSearchParams({
    action: 'mandatory_measures',
    dossier_id: String(dossierId),
  });
  const res = await apiRequest<WwftMandatoryMeasure[] | null | undefined>(
    'GET',
    `${API_BASE}/api/wwft.php?${params.toString()}`,
  );
  return Array.isArray(res.data) ? res.data : [];
}

/** Haal audit trail op. */
export async function fetchWwftAuditTrail(
  dossierId: number,
  limit = 50,
  offset = 0,
): Promise<WwftAuditTrailEntry[]> {
  const params = new URLSearchParams({
    action: 'audit_trail',
    dossier_id: String(dossierId),
    limit: String(limit),
    offset: String(offset),
  });
  const res = await apiRequest<WwftAuditTrailEntry[] | null | undefined>(
    'GET',
    `${API_BASE}/api/wwft.php?${params.toString()}`,
  );
  return Array.isArray(res.data) ? res.data : [];
}

/**
 * Uitvoerder van een auditregel in menselijke vorm: de naam bij een bekende
 * gebruiker, "Systeem" bij systeemacties zonder ingelogde gebruiker
 * (user_id 0, zoals CLI-backfills) en een terugval met id bij verwijderde
 * gebruikers.
 */
export function wwftAuditActorName(entry: Pick<WwftAuditTrailEntry, 'user_id' | 'user_name'>): string {
  if (entry.user_id === 0) return 'Systeem';
  return entry.user_name ?? `Gebruiker ${entry.user_id}`;
}

export async function saveWwftRegulatoryContext(
  dossierId: number,
  context: WwftStoredRegulatoryContext,
): Promise<void> {
  await apiRequest('POST', `${API_BASE}/api/wwft.php`, {
    action: 'regulatory_context',
    dossier_id: dossierId,
    context: {
      // `framework` én `applicableArticles` worden bewust niet overgenomen: de server
      // leidt het regime en de toepasselijke artikelen af uit `assessmentDate`
      // (grensdatum 2027-07-10). Clientwaardes zouden de enige bron van waarheid
      // kunnen ondermijnen.
      assessmentDate: context.assessmentDate ?? new Date().toISOString().slice(0, 10),
      applicableRulesetVersion: context.applicableRulesetVersion ?? null,
      applicableArticles: context.applicableArticles ?? [],
      regulatoryContext: context,
    },
  });
}

/** Openbaar event na het opslaan of verwijderen van een dossier. */
export function notifyWwftChanged(): void {
  window.dispatchEvent(new CustomEvent('wwft-dossiers-updated'));
}

/**
 * Bewaartermijn-overzicht (F7). Alleen voor beheerders beschikbaar; de API
 * weigert de actie voor andere rollen. Read-only: het overzicht meldt welke
 * termijnen verstreken zijn, maar verwijdert of anonymiseert niets.
 */
export async function fetchWwftRetentionOverview(): Promise<WwftRetentionOverview | null> {
  const params = new URLSearchParams({ action: 'retention_overview' });
  const res = await apiRequest<WwftRetentionOverview | null | undefined>(
    'GET',
    `${API_BASE}/api/wwft.php?${params.toString()}`,
  );
  if (!res.data) return null;
  const raw = res.data;
  const dossiers = Array.isArray(raw.dossiers) ? raw.dossiers : [];
  return {
    policy_years: Number(raw.policy_years ?? 0),
    policy_reference:
      raw.policy_reference == null || String(raw.policy_reference).trim() === ''
        ? null
        : String(raw.policy_reference),
    total: Number(raw.total ?? dossiers.length),
    eligible: Number(raw.eligible ?? 0),
    overdue: Number(raw.overdue ?? 0),
    dossiers: dossiers.map((row) => ({
      dossier_id: Number(row.dossier_id ?? 0),
      client_name: String(row.client_name ?? ''),
      dossier_status: String(row.dossier_status ?? ''),
      risk_class: String(row.risk_class ?? ''),
      handler_id: row.handler_id == null ? null : Number(row.handler_id),
      next_review_date: row.next_review_date == null ? null : String(row.next_review_date),
      base_date: row.base_date == null ? null : String(row.base_date),
      basis: (row.basis ?? null) as WwftRetentionOverview['dossiers'][number]['basis'],
      retention_until: row.retention_until == null ? null : String(row.retention_until),
      eligible: Boolean(row.eligible),
      overdue: Boolean(row.overdue),
      days_remaining: row.days_remaining == null ? null : Number(row.days_remaining),
    })),
  };
}

/**
 * Bewaartermijn-purge (fase 2.3, P1-3). Alleen rol `beheerder`; de server
 * weigert dossiers waarvan de termijn niet is verstreken.
 */
function mapWwftPurgeResult(raw: Record<string, unknown>): WwftPurgeResult {
  const scope = (raw.scope ?? {}) as Record<string, unknown>;
  const tables: Record<string, number> = {};
  const rawTables = (scope.tables ?? {}) as Record<string, unknown>;
  for (const [key, value] of Object.entries(rawTables)) {
    tables[key] = Number(value ?? 0);
  }
  const mappedScope: WwftPurgeScope = {
    dossier_id: Number(scope.dossier_id ?? 0),
    retention_until: String(scope.retention_until ?? ''),
    policy_years: Number(scope.policy_years ?? 0),
    basis: (scope.basis ?? null) as WwftPurgeScope['basis'],
    tables,
    suspicions_anonymized: Number(scope.suspicions_anonymized ?? 0),
    dossier_columns_cleared: Array.isArray(scope.dossier_columns_cleared)
      ? scope.dossier_columns_cleared.map(String)
      : [],
  };
  return {
    dry_run: Boolean(raw.dry_run ?? false),
    purged: Boolean(raw.purged ?? false),
    purge_id: raw.purge_id == null ? null : Number(raw.purge_id),
    scope: mappedScope,
  };
}

/**
 * Droge run: toont vooraf exact wat een purge zou verwijderen. Verandert
 * niets en schrijft geen logrij.
 */
export async function previewWwftRetentionPurge(dossierId: number): Promise<WwftPurgeResult> {
  const res = await apiRequest<Record<string, unknown>>(
    'POST',
    `${API_BASE}/api/wwft.php`,
    { action: 'retention_purge', dossier_id: dossierId, dry_run: true },
  );
  return mapWwftPurgeResult((res.data ?? {}) as Record<string, unknown>);
}

/**
 * Echte purge. Vereist de `retention_until` uit de preview, zodat nooit op
 * basis van een verouderde preview wordt gewist.
 */
export async function executeWwftRetentionPurge(
  dossierId: number,
  retentionUntil: string,
): Promise<WwftPurgeResult> {
  const res = await apiRequest<Record<string, unknown>>(
    'POST',
    `${API_BASE}/api/wwft.php`,
    {
      action: 'retention_purge',
      dossier_id: dossierId,
      dry_run: false,
      confirm: true,
      retention_until: retentionUntil,
    },
  );
  return mapWwftPurgeResult((res.data ?? {}) as Record<string, unknown>);
}

/**
 * Kantoorbrede compliance-instellingen ophalen. De grenzen van de bewaartermijn
 * reizen mee zodat de UI ze niet hoeft te dupliceren.
 */
export async function fetchWwftOfficeCompliance(): Promise<WwftOfficeCompliance> {
  const params = new URLSearchParams({ action: 'office_compliance' });
  const res = await apiRequest<Partial<WwftOfficeCompliance> | null>(
    'GET',
    `${API_BASE}/api/wwft.php?${params.toString()}`,
  );
  const raw = res.data ?? {};
  const governanceGroup = (
    value: unknown,
    fields: string[],
  ): Record<string, string | null> => {
    const source = (value ?? {}) as Record<string, unknown>;
    const out: Record<string, string | null> = {};
    for (const field of fields) {
      const text = String(source[field] ?? '').trim();
      out[field] = text === '' ? null : text;
    }
    return out;
  };
  const daily = governanceGroup(raw.dailyPolicymaker, ['name', 'position', 'since']);
  const officer = governanceGroup(raw.complianceOfficer, ['name', 'timeAvailable', 'authority']);
  const auditFn = governanceGroup(raw.auditFunction, ['auditor', 'lastReviewAt', 'nextReviewAt', 'reportReference']);
  const whistle = governanceGroup(raw.whistleblowing, ['contact', 'procedureRef']);
  const sanctions = governanceGroup(raw.sanctionsScreening, ['lastScreenedAt', 'scope', 'result']);
  return {
    requireSecondReviewForHigh: Boolean(raw.requireSecondReviewForHigh ?? false),
    defaultReviewerId: raw.defaultReviewerId == null ? null : Number(raw.defaultReviewerId),
retentionYears: Number(raw.retentionYears ?? 5),
    retentionYearsMin: Number(raw.retentionYearsMin ?? 1),
    retentionYearsMax: Number(raw.retentionYearsMax ?? 50),
    retentionPolicyReference:
      raw.retentionPolicyReference == null || String(raw.retentionPolicyReference).trim() === ''
        ? null
        : String(raw.retentionPolicyReference),
    dailyPolicymaker: {
      name: daily.name,
      position: daily.position,
      since: daily.since,
    },
    complianceOfficer: {
      name: officer.name,
      timeAvailable: officer.timeAvailable,
      authority: officer.authority,
    },
    auditFunction: {
      auditor: auditFn.auditor,
      lastReviewAt: auditFn.lastReviewAt,
      nextReviewAt: auditFn.nextReviewAt,
      reportReference: auditFn.reportReference,
    },
    whistleblowing: { contact: whistle.contact, procedureRef: whistle.procedureRef },
    sanctionsScreening: {
      lastScreenedAt: sanctions.lastScreenedAt,
      scope: sanctions.scope,
      result: sanctions.result,
    },
  };
}

/**
 * Opleiding, doorlichting en VOG per medewerker ophalen (fase 4). Alleen rol
 * `beheerder`; gebruikers zonder rij krijgen nullen.
 */
export async function fetchWwftStaffCompliance(): Promise<WwftStaffCompliance[]> {
  const params = new URLSearchParams({ action: 'staff_compliance' });
  const res = await apiRequest<{ rows?: Array<Record<string, unknown>> }>(
    'GET',
    `${API_BASE}/api/wwft.php?${params.toString()}`,
  );
  const rows = Array.isArray(res.data?.rows) ? res.data.rows : [];
  return rows.map((row) => ({
    userId: Number(row.userId ?? 0),
    userName: row.userName == null ? null : String(row.userName),
    trainingTopic: row.trainingTopic == null || String(row.trainingTopic).trim() === '' ? null : String(row.trainingTopic),
    trainingAt: row.trainingAt == null || String(row.trainingAt).trim() === '' ? null : String(row.trainingAt),
    screenedAt: row.screenedAt == null || String(row.screenedAt).trim() === '' ? null : String(row.screenedAt),
    screeningResult: row.screeningResult == null || String(row.screeningResult).trim() === '' ? null : String(row.screeningResult),
    vogValidUntil: row.vogValidUntil == null || String(row.vogValidUntil).trim() === '' ? null : String(row.vogValidUntil),
  }));
}

/**
 * Opleiding, doorlichting en VOG per medewerker opslaan (vervangt per rij).
 */
export async function saveWwftStaffCompliance(rows: WwftStaffCompliance[]): Promise<number> {
  const res = await apiRequest<{ saved?: number }>(
    'POST',
    `${API_BASE}/api/wwft.php`,
    {
      action: 'staff_compliance',
      rows: rows.map((row) => ({
        userId: row.userId,
        trainingTopic: row.trainingTopic ?? null,
        trainingAt: row.trainingAt ?? null,
        screenedAt: row.screenedAt ?? null,
        screeningResult: row.screeningResult ?? null,
        vogValidUntil: row.vogValidUntil ?? null,
      })),
    },
  );
  return Number(res.data?.saved ?? 0);
}

/**
 * KRA en risicobeleid ophalen. De server markeert de nieuwste versie per type
 * en of de reviewdatum is verstreken.
 */export async function fetchWwftOfficeDocuments(): Promise<WwftOfficeDocument[]> {
  const params = new URLSearchParams({ action: 'office_documents' });
  const res = await apiRequest<{ documents?: WwftOfficeDocument[] }>(
    'GET',
    `${API_BASE}/api/wwft.php?${params.toString()}`,
  );
  return Array.isArray(res.data?.documents) ? res.data.documents : [];
}

/**
 * Een nieuwe versie van de KRA of het risicobeleid vastleggen. Alleen de rol
 * `beheerder` mag dit; `approved_by` komt uit de sessie, niet uit de request.
 */
export async function saveWwftOfficeDocument(input: {
  doc_type: WwftOfficeDocument['doc_type'];
  version: string;
  title: string;
  summary?: string | null;
  approved_at?: string | null;
  effective_date?: string | null;
  review_due_date?: string | null;
  evidence_reference?: string | null;
}): Promise<{ id: number }> {
  const res = await apiRequest<{ id?: number }>('POST', `${API_BASE}/api/wwft.php`, {
    action: 'office_documents',
    ...input,
  });
  return { id: Number(res.data?.id ?? 0) };
}

/**
 * Kantoorbrede compliance-instellingen opslaan. Alleen de rol `beheerder` mag dit
 * (de server weigert het voor anderen); de server valideert en merged de waarden.
 */
export async function saveWwftOfficeCompliance(
  settings: Partial<WwftOfficeCompliance>,
): Promise<WwftOfficeCompliance> {
  // De dispatcher leest `action` uit de body, niet uit de querystring.
  const res = await apiRequest<Partial<WwftOfficeCompliance>>(
    'POST',
    `${API_BASE}/api/wwft.php`,
    { action: 'office_compliance', ...settings },
  );
  const raw = res.data ?? {};
  return {
    requireSecondReviewForHigh: Boolean(raw.requireSecondReviewForHigh ?? false),
    defaultReviewerId: raw.defaultReviewerId == null ? null : Number(raw.defaultReviewerId),
    retentionYears: Number(raw.retentionYears ?? 5),
    retentionYearsMin: Number(raw.retentionYearsMin ?? 1),
    retentionYearsMax: Number(raw.retentionYearsMax ?? 50),
    retentionPolicyReference:
      raw.retentionPolicyReference == null || String(raw.retentionPolicyReference).trim() === ''
        ? null
        : String(raw.retentionPolicyReference),
    dailyPolicymaker: (raw.dailyPolicymaker ?? {}) as WwftOfficeCompliance['dailyPolicymaker'],
    complianceOfficer: (raw.complianceOfficer ?? {}) as WwftOfficeCompliance['complianceOfficer'],
    auditFunction: (raw.auditFunction ?? {}) as WwftOfficeCompliance['auditFunction'],
    whistleblowing: (raw.whistleblowing ?? {}) as WwftOfficeCompliance['whistleblowing'],
    sanctionsScreening: (raw.sanctionsScreening ?? {}) as WwftOfficeCompliance['sanctionsScreening'],
  };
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
