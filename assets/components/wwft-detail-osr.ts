import { html } from 'lit';
import { showNotice } from '../render.ts';
import { formatDateNL, formatDateTimeNL } from '../utils.ts';
import { notifyWwftChanged, saveWwftOsrResearch, saveWwftOsrHit, reviewWwftOsrHit } from '../wwft.ts';
import {
  OSR_CATEGORIES,
  OSR_STATUS_LABELS,
  OSR_OUTCOME_LABELS,
  OSR_SUBJECT_LABELS,
  OSR_IDENTITY_MATCH_LABELS,
  OSR_SOURCE_TYPE_LABELS,
  OSR_SOURCE_RELIABILITY_LABELS,
  OSR_RELEVANCE_LABELS,
  buildOsrQuery,
  buildOsrCombinedQuery,
  osrSearchUrl,
} from '../wwft-osr.ts';
import type {
  WwftOsrSubject,
  WwftOsrHit,
  WwftOsrResearch,
  WwftOsrCategoryKey,
} from '../wwft-osr.ts';
import { store } from '../store.ts';
import type { WwftDetailHost } from './wwft-detail-shared.ts';

export function osrSubjects(host: WwftDetailHost): WwftOsrSubject[] {
    const d = host.draft;
    if (!d) return [];
    const subjects: WwftOsrSubject[] = [];
    subjects.push({
      type: 'CLIENT',
      id: 'client',
      label: d.client_name,
      kvkNumber: d.kvk_number ?? null,
    });
    const uboNodes = host.ubo?.nodes ?? [];
    for (const node of uboNodes) {
      if (node.type !== 'PERSON' && node.type !== 'ENTITY') continue;
      subjects.push({
        type: 'UBO',
        id: `ubo:${node.id}`,
        label: node.name,
        city: node.address?.city ?? null,
        birthYear: node.dateOfBirth ? String(node.dateOfBirth).slice(0, 4) : null,
        kvkNumber: node.identifiers?.find((i) => i.type === 'kvk')?.value ?? null,
      });
    }
    for (const person of host.identities) {
      if (person.role !== 'REPRESENTATIVE') continue;
      subjects.push({
        type: 'AUTHORIZED_PERSON',
        id: `auth:${person.personKey ?? person.fullName}`,
        label: person.fullName,
        city: person.city ?? null,
      });
    }
    return subjects;
  }

export function osrResearchStatusChanged(host: WwftDetailHost, status: WwftOsrResearch['status']): void {
    void host._saveOsrResearch(status, host.osr.research?.nextSearchAt ?? null);
  }

export async function saveOsrResearch(host: WwftDetailHost, status: WwftOsrResearch['status'], nextSearchAt: string | null): Promise<void> {
    try {
      const id = await saveWwftOsrResearch(host.dossierId, status, nextSearchAt);
      host.osr = {
        ...host.osr,
        research: {
          ...(host.osr.research ?? { id: undefined, dossierId: host.dossierId, status, nextSearchAt, lastRunAt: null, lastRunBy: null, reviewedBy: null, reviewedAt: null, hits: [] }),
          id,
          status,
          nextSearchAt,
          lastRunAt: status === 'IN_PROGRESS' ? new Date().toISOString() : host.osr.research?.lastRunAt ?? null,
        },
      };
      showNotice('Open source researchstatus opgeslagen.', 'success');
    } catch (e) {
      showNotice(e instanceof Error ? e.message : 'Opslaan mislukt.', 'error');
    }
  }

export async function logOsrSearch(host: WwftDetailHost, subject: WwftOsrSubject, category: WwftOsrCategoryKey): Promise<void> {
    const query = buildOsrQuery(subject, category);
    try {
      await saveWwftOsrResearch(host.dossierId, host.osr.research?.status ?? 'IN_PROGRESS', host.osr.research?.nextSearchAt ?? null, {
        subjectType: subject.type,
        subjectId: subject.id,
        subjectLabel: subject.label,
        category,
        query,
      });
      host.osr = {
        ...host.osr,
        research: {
          ...(host.osr.research ?? { id: undefined, dossierId: host.dossierId, status: 'IN_PROGRESS', nextSearchAt: null, lastRunAt: null, lastRunBy: null, reviewedBy: null, reviewedAt: null, hits: [] }),
          status: 'IN_PROGRESS',
          lastRunAt: new Date().toISOString(),
        },
      };
      showNotice('Zoekopdracht geregistreerd in het overzicht.', 'success');
    } catch (e) {
      showNotice(e instanceof Error ? e.message : 'Zoekopdracht niet geregistreerd.', 'error');
    }
  }

export async function saveOsrHit(host: WwftDetailHost, hit: WwftOsrHit, subject: WwftOsrSubject): Promise<void> {
    try {
      const id = await saveWwftOsrHit(host.dossierId, hit);
      const saved: WwftOsrHit = { ...hit, id };
      const key = (h: WwftOsrHit) =>
        h.subjectId === subject.id && h.subjectType === subject.type && h.category === hit.category;
      host.osr = {
        ...host.osr,
        hits: host.osr.hits.some(key)
          ? host.osr.hits.map((h) => (key(h) ? saved : h))
          : [saved, ...host.osr.hits],
      };
      showNotice('Bevinding opgeslagen.', 'success');
    } catch (e) {
      showNotice(e instanceof Error ? e.message : 'Bevinding niet opgeslagen.', 'error');
    }
  }

export async function reviewOsrHit(host: WwftDetailHost, hit: WwftOsrHit, outcome: 'CLEAR' | 'INCONCLUSIVE' | 'HIT'): Promise<void> {
    if (hit.id == null) return;
    try {
      await reviewWwftOsrHit(host.dossierId, hit.id, outcome);
      host.osr = {
        ...host.osr,
        hits: host.osr.hits.map((h) =>
          h.id === hit.id
            ? { ...h, outcome, confirmedAt: new Date().toISOString(), confirmedBy: store.currentUser?.id ?? null }
            : h,
        ),
      };
      showNotice(`Bevinding bevestigd als ${OSR_OUTCOME_LABELS[outcome].label}.`, 'success');
      notifyWwftChanged();
    } catch (e) {
      showNotice(e instanceof Error ? e.message : 'Bevestigen mislukt.', 'error');
    }
  }

export function osrHitFor(host: WwftDetailHost, subject: WwftOsrSubject, category: WwftOsrCategoryKey): WwftOsrHit {
    return (
      host.osr.hits.find(
        (h) => h.subjectId === subject.id && h.subjectType === subject.type && h.category === category,
      ) ?? {
        dossierId: host.dossierId,
        subjectType: subject.type,
        subjectId: subject.id,
        subjectLabel: subject.label,
        category,
        query: buildOsrQuery(subject, category),
        sourceName: '',
        url: null,
        title: null,
        foundAt: null,
        foundByName: '',
        identityMatch: '',
        sourceType: '',
        sourceReliability: '',
        wwftRelevance: '',
        relevanceNote: null,
        riskFactorCategory: '',
        outcome: 'PENDING',
        confirmedBy: null,
        confirmedAt: null,
      }
    );
  }

export function setOsrHitDraft(host: WwftDetailHost, subject: WwftOsrSubject, category: WwftOsrCategoryKey, patch: Partial<WwftOsrHit>): void {
    const index = host.osr.hits.findIndex(
      (h) => h.subjectId === subject.id && h.subjectType === subject.type && h.category === category,
    );
    const current = host._osrHitFor(subject, category);
    const updated = { ...current, ...patch };
    const hits = [...host.osr.hits];
    if (index >= 0) {
      hits[index] = updated;
    } else if (Object.values(patch).some((v) => v !== '' && v !== null)) {
      hits.unshift(updated);
    }
    host.osr = { ...host.osr, hits };
  }

export function canReviewOsr(host: WwftDetailHost): boolean {
    if (!store.currentUser) return false;
    if (store.currentUser.role === 'beheerder') return true;
    return host.reviewerId === store.currentUser.id;
  }

export function renderOsr(host: WwftDetailHost) {
    const subjects = host._osrSubjects();
    const wf = host.draft?.workflow;
    const openHits = wf?.open_osr_hits ?? [];
    return html`
      <section class="wwft-osr-section">
        <h4>Open Source Research</h4>
        <p class="field-hint">
          Handmatig onderzoeksinstrument met voorgedefinieerde zoekopdrachten voor
          doorlopend cliëntenonderzoek en monitoring (art. 3 Wwft); geen
          sanctiescreening. Een hit
          is nog geen risicofactor: pas een bevestigde, relevante integriteit-bevinding
          wordt onderbouwd als negatieve berichtgeving (RF_ADVERSE) vastgelegd. Valideer
          altijd eerst of het om hetzelfde subject gaat (identiteitsmatch). Gegevens
          alleen voor WWFT-naleving, niet voor commerciële doelen.
        </p>
        ${openHits.length > 0
          ? html`<p class="field-hint" role="note">
              ${openHits.length === 1
                ? `Eén openstaande bevinding (${openHits[0]?.subject_label ?? ''})`
                : `${openHits.length} openstaande bevindingen (${openHits.map((hit) => hit.subject_label).join(', ')})`}:
              beoordeel voor goedkeuring; dit blokkeert de goedkeuring niet.
            </p>`
          : ''}
        ${wf?.osr_review_due === true
          ? html`<p class="field-hint" role="note">
              De heronderzoekdatum${host.osr.research?.nextSearchAt ? ` (${formatDateNL(host.osr.research.nextSearchAt)})` : ''} is
              verstreken; plan heronderzoek.
            </p>`
          : ''}
        ${host.osrError
          ? html`<p class="field-error" role="alert">${host.osrError}</p>`
          : ''}
        ${
          host.osr.research
            ? html`
                <div class="wwft-grid wwft-osr-status">
                  <div class="form-group">
                    <label for="wwft-osr-status">Status onderzoek</label>
                    <select
                      id="wwft-osr-status"
                      .value=${host.osr.research.status}
                      @change=${(e: Event) =>
                        host._osrResearchStatusChanged((e.target as HTMLSelectElement).value as WwftOsrResearch['status'])}
                    >
                      ${Object.entries(OSR_STATUS_LABELS).map(([value, meta]) => html`
                        <option value=${value}>${meta.label}</option>
                      `)}
                    </select>
                  </div>
                  <div class="form-group">
                    <label for="wwft-osr-next">Heronderzoek uiterlijk</label>
                    <input
                      id="wwft-osr-next"
                      type="date"
                      .value=${host.osr.research.nextSearchAt ?? ''}
                      @change=${(e: Event) =>
                        host._saveOsrResearch(host.osr.research?.status ?? 'IN_PROGRESS', (e.target as HTMLInputElement).value || null)}
                    />
                  </div>
                </div>
              `
            : html`
                <div class="wwft-actions">
                  <button
                    class="btn-sm"
                    type="button"
                    @click=${() => host._saveOsrResearch('IN_PROGRESS', null)}
                  >
                    Start onderzoek
                  </button>
                </div>
              `
        }
        ${subjects.length === 0
          ? html`<p class="field-hint">Geen onderwerpen beschikbaar voor dit dossier.</p>`
          : ''}
        ${subjects.map((subject) => {
          const subjectKey = `${subject.type}:${subject.id}`;
          return html`
            <details class="wwft-osr-subject" data-osr-subject=${subjectKey}>
              <summary>
                <strong>${OSR_SUBJECT_LABELS[subject.type]}: ${subject.label}</strong>
              </summary>
              <div class="wwft-osr-subject-actions">
                <a
                  class="btn-sm"
                  href=${osrSearchUrl('google', buildOsrCombinedQuery(subject))}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="Brede zoekopdracht met alle categorie-trefwoorden in één keer"
                >
                  Alle categorieën in Google
                </a>
                <a
                  class="btn-sm"
                  href=${osrSearchUrl('opensanctions', subject.label)}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  OpenSanctions
                </a>
              </div>
              <div class="wwft-osr-query-list">
                ${OSR_CATEGORIES.map((category) => {
                  const hit = host._osrHitFor(subject, category.key);
                  const q = buildOsrQuery(subject, category.key);
                  const outcomeMeta = OSR_OUTCOME_LABELS[hit.outcome];
                  return html`
                    <div class="wwft-osr-query-row">
                      <div class="wwft-osr-query-meta">
                        <strong>${category.label}</strong>
                        <span class="w-badge ${outcomeMeta.cls}">${outcomeMeta.label}</span>
                      </div>
                      <code class="wwft-osr-query">${q}</code>
                      <div class="wwft-osr-query-actions">
                        <a
                          class="btn-sm"
                          href=${osrSearchUrl('google', q)}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          Zoek in Google
                        </a>
                        <button class="btn-sm" type="button" @click=${() => host._logOsrSearch(subject, category.key)}>
                          Zoekopdracht geregistreerd
                        </button>
                      </div>
                      <fieldset class="wwft-osr-hit-form">
                        <legend>Bevinding (optioneel)</legend>
                        <div class="wwft-grid">
                          <label class="form-group">Bron (naam)
                            <input type="text" maxlength="255" .value=${hit.sourceName} @input=${(e: Event) => host._setOsrHitDraft(subject, category.key, { sourceName: (e.target as HTMLInputElement).value } as Partial<WwftOsrHit>)} />
                          </label>
                          <label class="form-group">URL
                            <input type="url" maxlength="1024" .value=${hit.url ?? ''} @change=${(e: Event) => host._setOsrHitDraft(subject, category.key, { url: (e.target as HTMLInputElement).value || null } as Partial<WwftOsrHit>)} />
                          </label>
                          <label class="form-group">Identiteitsmatch
                            <select .value=${hit.identityMatch} @change=${(e: Event) => host._setOsrHitDraft(subject, category.key, { identityMatch: (e.target as HTMLSelectElement).value as WwftOsrHit['identityMatch'] } as Partial<WwftOsrHit>)}>
                              <option value="">—</option>
                              ${Object.entries(OSR_IDENTITY_MATCH_LABELS)
                                .filter(([k]) => k !== '')
                                .map(([value, label]) => html`<option value=${value}>${label}</option>`)}
                            </select>
                          </label>
                          <label class="form-group">Brontype
                            <select .value=${hit.sourceType} @change=${(e: Event) => host._setOsrHitDraft(subject, category.key, { sourceType: (e.target as HTMLSelectElement).value as WwftOsrHit['sourceType'] } as Partial<WwftOsrHit>)}>
                              <option value="">—</option>
                              ${Object.entries(OSR_SOURCE_TYPE_LABELS)
                                .filter(([k]) => k !== '')
                                .map(([value, label]) => html`<option value=${value}>${label}</option>`)}
                            </select>
                          </label>
                          <label class="form-group">Bronbetrouwbaarheid
                            <select .value=${hit.sourceReliability} @change=${(e: Event) => host._setOsrHitDraft(subject, category.key, { sourceReliability: (e.target as HTMLSelectElement).value as WwftOsrHit['sourceReliability'] } as Partial<WwftOsrHit>)}>
                              <option value="">—</option>
                              ${Object.entries(OSR_SOURCE_RELIABILITY_LABELS)
                                .filter(([k]) => k !== '')
                                .map(([value, label]) => html`<option value=${value}>${label}</option>`)}
                            </select>
                          </label>
                          <label class="form-group">Relevantie
                            <select .value=${hit.wwftRelevance} @change=${(e: Event) => host._setOsrHitDraft(subject, category.key, { wwftRelevance: (e.target as HTMLSelectElement).value as WwftOsrHit['wwftRelevance'] } as Partial<WwftOsrHit>)}>
                              <option value="">—</option>
                              ${Object.entries(OSR_RELEVANCE_LABELS)
                                .filter(([k]) => k !== '')
                                .map(([value, label]) => html`<option value=${value}>${label}</option>`)}
                            </select>
                          </label>
                          <label class="form-group">Risicocategorie
                            <select .value=${hit.riskFactorCategory} @change=${(e: Event) => host._setOsrHitDraft(subject, category.key, { riskFactorCategory: (e.target as HTMLSelectElement).value as WwftOsrHit['riskFactorCategory'] } as Partial<WwftOsrHit>)}>
                              <option value="">Geen risicofactor</option>
                              <option value="integriteit">Integriteit</option>
                            </select>
                          </label>
                          <label class="form-group wwft-osr-full">Toelichting
                            <textarea maxlength="4000" rows="2" .value=${hit.relevanceNote ?? ''} @input=${(e: Event) => host._setOsrHitDraft(subject, category.key, { relevanceNote: (e.target as HTMLTextAreaElement).value } as Partial<WwftOsrHit>)}></textarea>
                          </label>
                        </div>
                        <div class="wwft-actions">
                          <button class="btn-sm" type="button" @click=${() => host._saveOsrHit(host._osrHitFor(subject, category.key), subject)}>
                            Bevinding opslaan
                          </button>
                        </div>
                        ${host._canReviewOsr() && hit.id != null
                          ? html`
                              <div class="wwft-actions">
                                <button class="btn-sm" type="button" @click=${() => host._reviewOsrHit(hit, 'HIT')}>Bevestig als bevinding</button>
                                <button class="btn-sm" type="button" @click=${() => host._reviewOsrHit(hit, 'CLEAR')}>CLEAR (false positive)</button>
                                <button class="btn-sm" type="button" @click=${() => host._reviewOsrHit(hit, 'INCONCLUSIVE')}>Onbeslist</button>
                              </div>
                            `
                          : hit.confirmedAt
                            ? html`<p class="field-hint">Bevestigd op ${formatDateTimeNL(hit.confirmedAt)}.</p>`
                            : hit.id != null
                              ? html`<p class="field-hint">Alleen de reviewer of beheerder kan deze bevinding bevestigen.</p>`
                              : ''}
                        ${hit.relevanceNote
                          ? html`<p class="field-hint wwft-osr-note">
                              ${hit.title ? html`<strong>${hit.title}</strong> — ` : ''}${hit.relevanceNote}
                            </p>`
                          : ''}
                      </fieldset>
                    </div>
                  `;
                })}
              </div>
            </details>
          `;
        })}
      </section>
    `;
  }
