import { html, nothing } from 'lit';
import { showNotice } from '../render.ts';
import { UboGraphEngine } from '../wwft-ubo-engine.js';
import {
  notifyWwftChanged,
  saveWwftUboStructure,
  fetchWwftUboRegisterCheck,
  saveWwftUboRegisterCheck,
  WWFT_UBO_STATUS_LABELS,
  WWFT_UBO_TYPE_LABELS,
  WWFT_UBO_CONTROL_LABELS,
} from '../wwft.ts';
import type {
  WwftStoredUboStructure,
  WwftUboNode,
  WwftUboIdentifier,
  WwftUboAssessment,
  WwftUboRegisterCheck,
} from '../wwft.ts';
import { CONTROL_TYPES, EMPTY_UBO_FORM, toNumber } from './wwft-detail-shared.ts';
import type { UboForm, WwftDetailHost } from './wwft-detail-shared.ts';

export function isUboVisible(host: WwftDetailHost): boolean {
    if (!host.ubo) return false;
    return (host.draft?.legal_form ?? '').trim().toLowerCase() !== 'eenmanszaak';
  }

export function uboEngine(host: WwftDetailHost): UboGraphEngine {
    return UboGraphEngine.import({
      clientId: host.draft?.client_id ?? 0,
      nodes: host.ubo?.nodes ?? [],
      edges: host.ubo?.edges ?? [],
      rootNodeId: host.ubo?.rootNodeId ?? host.ubo?.nodes[0]?.id ?? '',
      assessment: host.ubo?.assessment,
    });
  }

export function uboAssessment(host: WwftDetailHost): WwftUboAssessment {
    const engine = host._uboEngine();
    const results = engine.calculateUBOs();
    const determinationStatus = engine.determineUboStatus();
    const legalBasis = ['AMLR Art. 51-53'];
    if (
      determinationStatus === 'SENIOR_OFFICIAL_DESIGNATED' ||
      determinationStatus === 'CANNOT_BE_ESTABLISHED'
    ) {
      legalBasis.push('AMLR Art. 57');
    }
    return {
      uboIdentified: results.some((r) => r.isUbo),
      gaps: engine.identifyGaps(),
      complexStructure: (host.ubo?.nodes.length ?? 0) > 3,
      determinationStatus,
      legalBasis,
    };
  }

export function setUboForm(host: WwftDetailHost, patch: Partial<UboForm>): void {
    host.uboForm = { ...host.uboForm, ...patch };
  }

export function uboAddNode(host: WwftDetailHost, e: Event): void {
    e.preventDefault();
    const name = host.uboForm.name.trim();
    if (!name) {
      showNotice('Geef een naam voor de node.', 'error');
      return;
    }
    const nodes = [...(host.ubo?.nodes ?? [])];
    if (nodes.some((n) => n.id === name)) {
      showNotice('Deze node bestaat al.', 'error');
      return;
    }
    const ownershipPct = toNumber(host.uboForm.nodeOwnership);
    const controlPct = toNumber(host.uboForm.nodeControl);
    nodes.push({
      id: name,
      type: host.uboForm.type,
      name,
      isUbo: false,
      ownershipPct,
      controlPct,
      controlType: controlPct !== undefined ? host.uboForm.nodeControlType : undefined,
      dataQuality: 'UNVERIFIED',
    });
    host.ubo = { ...(host.ubo as WwftStoredUboStructure), nodes, edges: [...(host.ubo?.edges ?? [])] };
    host.uboForm = { ...host.uboForm, ...EMPTY_UBO_FORM };
  }

export function uboAddEdge(host: WwftDetailHost, e: Event): void {
    e.preventDefault();
    const from = host.uboForm.from;
    const to = host.uboForm.to;
    if (!from || !to) {
      showNotice('Kies zowel de bron als de doelnode.', 'error');
      return;
    }
    const edges = [...(host.ubo?.edges ?? [])];
    edges.push({
      from,
      to,
      ownershipPct: toNumber(host.uboForm.edgeOwnership) ?? 0,
      controlPct: toNumber(host.uboForm.edgeControl) ?? 0,
      controlType: host.uboForm.edgeControlType,
      evidence: host.uboForm.edgeEvidence.trim()
        ? { note: host.uboForm.edgeEvidence.trim() }
        : undefined,
    });
    host.ubo = { ...(host.ubo as WwftStoredUboStructure), nodes: [...(host.ubo?.nodes ?? [])], edges };
    host.uboForm = { ...host.uboForm, from: '', to: '', edgeOwnership: '', edgeControl: '', edgeEvidence: '' };
  }

export function uboRemoveNode(host: WwftDetailHost, e: Event): void {
    const id = (e.currentTarget as HTMLElement).dataset.id ?? '';
    if (!id || id === host.ubo?.rootNodeId) {
      showNotice('De cliënt zelf kan niet worden verwijderd.', 'error');
      return;
    }
    host.ubo = {
      ...(host.ubo as WwftStoredUboStructure),
      nodes: (host.ubo?.nodes ?? []).filter((n) => n.id !== id),
      edges: (host.ubo?.edges ?? []).filter((edge) => edge.from !== id && edge.to !== id),
    };
  }

export function updateUboNode(host: WwftDetailHost, nodeId: string, patch: Partial<WwftUboNode>): void {
    if (!host.ubo) return;
    host.ubo = {
      ...host.ubo,
      nodes: host.ubo.nodes.map((node) =>
        node.id === nodeId ? { ...node, ...patch } : node,
      ),
    };
  }

export function updateUboIdentifier(host: WwftDetailHost, nodeId: string, index: number, patch: Partial<WwftUboIdentifier>): void {
    const node = host.ubo?.nodes.find((item) => item.id === nodeId);
    if (!node) return;
    const identifiers = [...(node.identifiers ?? [])];
    identifiers[index] = { ...identifiers[index], ...patch };
    host._updateUboNode(nodeId, { identifiers });
  }

export function addUboIdentifier(host: WwftDetailHost, nodeId: string): void {
    const node = host.ubo?.nodes.find((item) => item.id === nodeId);
    if (!node) return;
    host._updateUboNode(nodeId, {
      identifiers: [...(node.identifiers ?? []), { type: '', value: '' }],
    });
  }

export function removeUboIdentifier(host: WwftDetailHost, nodeId: string, index: number): void {
    const node = host.ubo?.nodes.find((item) => item.id === nodeId);
    if (!node) return;
    host._updateUboNode(nodeId, {
      identifiers: (node.identifiers ?? []).filter((_, itemIndex) => itemIndex !== index),
    });
  }

export async function uboSave(host: WwftDetailHost, e: Event): Promise<void> {
    e.preventDefault();
    if (!host.ubo) return;
    const engine = host._uboEngine();
    const results = engine.calculateUBOs();
    const isUbo = new Map(results.map((r) => [r.nodeId, r.isUbo]));
    const assessment = host._uboAssessment();
    const structure: WwftStoredUboStructure = {
      nodes: (host.ubo.nodes ?? []).map((n) => ({
        ...n,
        isUbo: isUbo.get(n.id) ?? false,
      })),
      edges: host.ubo.edges ?? [],
      rootNodeId: host.ubo.rootNodeId,
      determinationStatus: assessment.determinationStatus,
      assessment,
    };
    try {
      await saveWwftUboStructure(
        host.dossierId,
        structure,
        host.draft?.client_id ?? 0,
      );
      host.ubo = structure;
      showNotice('UBO-structuur opgeslagen.', 'success');
    } catch (err) {
showNotice(
        err instanceof Error ? err.message : 'UBO-structuur opslaan mislukt.',
        'error',
      );
    }
  }

/**
 * UBO-registercontrole opslaan (art. 4 lid 2, 10c Wwft). Leest de conceptwaarden
 * uit `host.uboRegister`, dat het formulier via `_setUboRegister` bijwerkt.
 * Na het opslaan wordt de vastgelegde stand opnieuw opgehaald, zodat de UI
 * toont wat de server heeft bewaard en niet wat er is verstuurd.
 */
export async function saveUboRegister(host: WwftDetailHost, e: Event): Promise<void> {
    e.preventDefault();
    // `checked_by` komt uit de sessie; meesturen zou de server toch negeren.
    // (rest-sibling, dus geen ongebruikte-variabele-waarschuwing.)
    const { checked_by: _ignored, ...draft } = host.uboRegister ?? {};
    try {
      await saveWwftUboRegisterCheck(host.dossierId, draft);
      host.uboRegister = await fetchWwftUboRegisterCheck(host.dossierId);
      notifyWwftChanged();
      showNotice('UBO-registercontrole opgeslagen.', 'success');
    } catch (err) {
      showNotice(
        err instanceof Error ? err.message : 'UBO-registercontrole opslaan mislukt.',
        'error',
      );
    }
  }

export function hasLegacySoleProprietorUbo(host: WwftDetailHost): boolean {
    if (host._uboVisible || !host.ubo) return false;
    const nodes = host.ubo.nodes ?? [];
    const edges = host.ubo.edges ?? [];
    return nodes.length > 1 || edges.length > 0 || nodes.some((node) => node.isUbo);
  }

export async function clearLegacySoleProprietorUbo(host: WwftDetailHost): Promise<void> {
    if (!host.draft || !host._hasLegacySoleProprietorUbo()) return;
    const emptyStructure: WwftStoredUboStructure = {
      nodes: [],
      edges: [],
      rootNodeId: '',
      determinationStatus: 'NOT_INVESTIGATED',
      assessment: {
        uboIdentified: false,
        gaps: [],
        complexStructure: false,
        determinationStatus: 'NOT_INVESTIGATED',
        legalBasis: [],
      },
    };
    try {
      await saveWwftUboStructure(
        host.dossierId,
        emptyStructure,
        host.draft.client_id,
      );
      host.ubo = emptyStructure;
      notifyWwftChanged();
      showNotice('De oude UBO-structuur is geleegd; de wijziging staat in de audittrail.', 'success');
    } catch (err) {
      showNotice(
        err instanceof Error ? err.message : 'Oude UBO-gegevens wissen mislukt.',
        'error',
      );
    }
  }

export function renderUbo(host: WwftDetailHost) {
    if (!host.ubo) {
      // Nog geen structuur opgeslagen: toon alleen de registercontrole, zodat
      // die onafhankelijk van de structuur kan worden vastgelegd. Voor een
      // eenmanszaak is er geen registercontrole nodig. Let op: _uboVisible
      // geeft zelf false terug zonder structuur, dus de rechtsvorm staat hier
      // expliciet.
      const legalForm = (host.draft?.legal_form ?? '').trim().toLowerCase();
      return legalForm !== 'eenmanszaak' ? renderUboRegister(host) : nothing;
    }
    if (!host._uboVisible) {
      if (!host._hasLegacySoleProprietorUbo()) return nothing;
      return html`
        <section class="wwft-step-module wwft-ubo-legacy" role="status">
          <h5>Oude UBO-gegevens gevonden</h5>
          <p class="field-hint">
            De rechtsvorm is eenmanszaak. Een eenmanszaak heeft geen UBO-structuur;
            deze bestaande structuur wordt niet automatisch verwijderd. Leg de structuur
            expliciet leeg vast om de oude waarden in de audittrail te behouden.
          </p>
          <button
            class="btn-sm"
            type="button"
            @click=${() => void host._clearLegacySoleProprietorUbo()}
          >
            UBO-structuur leeg vastleggen
          </button>
        </section>
      `;
    }
    const nodes = host.ubo.nodes ?? [];
    const edges = host.ubo.edges ?? [];
    const assessment = host._uboAssessment();
    const results = host._uboEngine().calculateUBOs();
    const statusLabel =
      WWFT_UBO_STATUS_LABELS[assessment.determinationStatus] ??
      assessment.determinationStatus;
    const nameOf = (id: string) => nodes.find((n) => n.id === id)?.name ?? id;

    return html`
      <div class="wwft-step-module wwft-ubo-structure">
        <h5>UBO-structuur (art. 51-60 AMLR)</h5>
        <p class="field-hint">
          Eigendom (minimaal 25%) en feitelijke zeggenschap worden afzonderlijk
          vastgelegd. De beoordeling wordt bij iedere opslag opnieuw uit de keten
          afgeleid.
        </p>

        <p>
          <strong>Determinatie:</strong> ${statusLabel} —
          ${assessment.uboIdentified ? 'Geïdentificeerde UBO' : 'Geen UBO geïdentificeerd'}
        </p>
        <p class="field-hint">Juridische basis: ${assessment.legalBasis.join(', ')}</p>

        <h5>Relaties</h5>
        <ul class="wwft-ubo-list">
          ${edges.map(
            (edge) => html`
              <li>
                ${nameOf(edge.from)} → ${nameOf(edge.to)} ·
                eigendom ${edge.ownershipPct}% ·
                ${WWFT_UBO_CONTROL_LABELS[edge.controlType] ?? edge.controlType}
                ${edge.controlPct > 0 ? `· controle ${edge.controlPct}%` : ''}
                ${edge.evidence?.note ? html`<p class="wwft-ubo-evidence">Onderbouwing: ${edge.evidence.note}</p>` : ''}
              </li>
            `,
          )}
        </ul>

        <h5>Nodes</h5>
        <ul class="wwft-ubo-list">
          ${nodes.map(
            (n) => html`
              <li>
                <div class="wwft-ubo-node-row">
                  <span>
                    <strong>${n.name}</strong>
                    (${WWFT_UBO_TYPE_LABELS[n.type] ?? n.type})
                    ${n.ownershipPct !== undefined ? html` · eigendom ${n.ownershipPct}%` : ''}
                    ${n.controlPct !== undefined ? html` · controle ${n.controlPct}%` : ''}
                  </span>
                  <button
                    type="button"
                    class="btn-sm"
                    data-id=${n.id}
                    @click=${host._uboRemoveNode}
                  >
                    Verwijderen
                  </button>
                </div>
                <details class="wwft-ubo-verification" data-node-id=${n.id}>
                  <summary>Identiteits- en verificatiegegevens</summary>
                  <p class="field-hint">
                    Leg hier de beschikbare gegevens vast. Verwijzingen naar brondocumenten en overige onderzoeksbevindingen blijven onderdeel van het dossier.
                  </p>
                  <div class="wwft-grid">
                    <label class="form-group">
                      Datakwaliteit
                      <select
                        data-ubo-field="data-quality"
                        .value=${n.dataQuality ?? 'UNVERIFIED'}
                        @change=${(e: Event) =>
                          host._updateUboNode(n.id, {
                            dataQuality: (e.target as HTMLSelectElement).value as WwftUboNode['dataQuality'],
                          })}
                      >
                        <option value="UNVERIFIED">Niet geverifieerd</option>
                        <option value="SELF_DECLARED">Zelfverklaard</option>
                        <option value="VERIFIED">Geverifieerd</option>
                      </select>
                    </label>
                    <label class="form-group">
                      Nationaliteit
                      <input
                        type="text"
                        data-ubo-field="nationality"
                        .value=${n.nationality ?? ''}
                        @input=${(e: Event) =>
                          host._updateUboNode(n.id, {
                            nationality: (e.target as HTMLInputElement).value || null,
                          })}
                      />
                    </label>
                    <label class="form-group">
                      FIN
                      <input
                        type="text"
                        data-ubo-field="fin"
                        .value=${n.fin ?? ''}
                        @input=${(e: Event) =>
                          host._updateUboNode(n.id, {
                            fin: (e.target as HTMLInputElement).value || null,
                          })}
                      />
                    </label>
                    <label class="form-group">
                      Geboortedatum
                      <input
                        type="date"
                        data-ubo-field="date-of-birth"
                        .value=${n.dateOfBirth ?? ''}
                        @input=${(e: Event) =>
                          host._updateUboNode(n.id, {
                            dateOfBirth: (e.target as HTMLInputElement).value || null,
                          })}
                      />
                    </label>
                  </div>
                  <h6>Adres</h6>
                  <div class="wwft-grid">
                    <label class="form-group">
                      Straat
                      <input
                        type="text"
                        data-ubo-field="address-street"
                        .value=${n.address?.street ?? ''}
                        @input=${(e: Event) =>
                          host._updateUboNode(n.id, {
                            address: {
                              ...n.address,
                              street: (e.target as HTMLInputElement).value,
                            },
                          })}
                      />
                    </label>
                    <label class="form-group">
                      Huisnummer en toevoeging
                      <input
                        type="text"
                        data-ubo-field="address-house-number"
                        .value=${[n.address?.houseNumber, n.address?.addition].filter(Boolean).join(' ')}
                        @input=${(e: Event) => {
                          const [houseNumber = '', ...addition] = (e.target as HTMLInputElement).value.split(' ');
                          host._updateUboNode(n.id, {
                            address: { ...n.address, houseNumber, addition: addition.join(' ') },
                          });
                        }}
                      />
                    </label>
                    <label class="form-group">
                      Postcode
                      <input
                        type="text"
                        data-ubo-field="address-postcode"
                        .value=${n.address?.postcode ?? ''}
                        @input=${(e: Event) =>
                          host._updateUboNode(n.id, {
                            address: {
                              ...n.address,
                              postcode: (e.target as HTMLInputElement).value,
                            },
                          })}
                      />
                    </label>
                    <label class="form-group">
                      Plaats
                      <input
                        type="text"
                        data-ubo-field="address-city"
                        .value=${n.address?.city ?? ''}
                        @input=${(e: Event) =>
                          host._updateUboNode(n.id, {
                            address: { ...n.address, city: (e.target as HTMLInputElement).value },
                          })}
                      />
                    </label>
                    <label class="form-group">
                      Land
                      <input
                        type="text"
                        data-ubo-field="address-country"
                        .value=${n.address?.country ?? ''}
                        @input=${(e: Event) =>
                          host._updateUboNode(n.id, {
                            address: { ...n.address, country: (e.target as HTMLInputElement).value },
                          })}
                      />
                    </label>
                  </div>
                  <h6>Identificerende gegevens</h6>
                  ${(n.identifiers ?? []).map(
                    (identifier, index) => html`
                      <div class="wwft-grid wwft-ubo-identifier-row">
                        <label class="form-group">
                          Type
                          <input
                            type="text"
                            data-ubo-field=${`identifier-type-${index}`}
                            .value=${identifier.type}
                            @input=${(e: Event) =>
                              host._updateUboIdentifier(n.id, index, {
                                type: (e.target as HTMLInputElement).value,
                              })}
                          />
                        </label>
                        <label class="form-group">
                          Nummer
                          <input
                            type="text"
                            data-ubo-field=${`identifier-value-${index}`}
                            .value=${identifier.value}
                            @input=${(e: Event) =>
                              host._updateUboIdentifier(n.id, index, {
                                value: (e.target as HTMLInputElement).value,
                              })}
                          />
                        </label>
                        <label class="form-group">
                          Uitgevende instantie
                          <input
                            type="text"
                            data-ubo-field=${`identifier-authority-${index}`}
                            .value=${identifier.issuingAuthority ?? ''}
                            @input=${(e: Event) =>
                              host._updateUboIdentifier(n.id, index, {
                                issuingAuthority: (e.target as HTMLInputElement).value,
                              })}
                          />
                        </label>
                        <button
                          type="button"
                          class="btn-sm w-btn-danger"
                          @click=${() => host._removeUboIdentifier(n.id, index)}
                        >
                          Verwijderen
                        </button>
                      </div>
                    `,
                  )}
                  <button
                    type="button"
                    class="btn-sm"
                    @click=${() => host._addUboIdentifier(n.id)}
                  >
                    Identificerend gegeven toevoegen
                  </button>
                </details>
              </li>
            `,
          )}
        </ul>

        ${results.length > 0
          ? html`
              <h5>Beoordeling per persoon</h5>
              <ul class="wwft-ubo-list">
                ${results.map(
                  (r) => html`
                    <li>
                      <strong>${nameOf(r.nodeId)}</strong> — UBO
                      <ul>
                        ${r.reasons.map((reason) => html`<li>${reason}</li>`)}
                      </ul>
                    </li>
                  `,
                )}
              </ul>
            `
          : ''}

        <h5>Node toevoegen</h5>
        <form class="wwft-grid" @submit=${host._uboAddNode}>
          <div class="form-group">
            <label for="wwft-ubo-node-name">Naam</label>
            <input
              id="wwft-ubo-node-name"
              type="text"
              .value=${host.uboForm.name}
              @input=${(e: Event) => host._setUboForm({ name: (e.target as HTMLInputElement).value })}
            />
          </div>
          <div class="form-group">
            <label for="wwft-ubo-node-type">Type</label>
            <select
              id="wwft-ubo-node-type"
              .value=${host.uboForm.type}
              @change=${(e: Event) =>
                host._setUboForm({
                  type: (e.target as HTMLSelectElement).value as UboForm['type'],
                })}
            >
              ${Object.entries(WWFT_UBO_TYPE_LABELS).map(
                ([value, label]) => html`<option value=${value}>${label}</option>`,
              )}
            </select>
          </div>
          <div class="form-group">
            <label for="wwft-ubo-node-ownership">Eigendom %</label>
            <input
              id="wwft-ubo-node-ownership"
              type="number"
              step="0.1"
              .value=${host.uboForm.nodeOwnership}
              @input=${(e: Event) => host._setUboForm({ nodeOwnership: (e.target as HTMLInputElement).value })}
            />
          </div>
          <div class="form-group">
            <label for="wwft-ubo-node-control">Controle %</label>
            <input
              id="wwft-ubo-node-control"
              type="number"
              step="0.1"
              .value=${host.uboForm.nodeControl}
              @input=${(e: Event) => host._setUboForm({ nodeControl: (e.target as HTMLInputElement).value })}
            />
          </div>
          <div class="form-group">
            <label for="wwft-ubo-node-control-type">Controle via</label>
            <select
              id="wwft-ubo-node-control-type"
              .value=${host.uboForm.nodeControlType}
              @change=${(e: Event) =>
                host._setUboForm({
                  nodeControlType: (e.target as HTMLSelectElement)
                    .value as UboForm['nodeControlType'],
                })}
            >
              ${CONTROL_TYPES.map(
                (t) => html`<option value=${t}>${WWFT_UBO_CONTROL_LABELS[t]}</option>`,
              )}
            </select>
          </div>
          <label class="form-group wwft-ubo-edge-evidence">
            Onderbouwing of bewijsnotitie
            <textarea
              rows="2"
              .value=${host.uboForm.edgeEvidence}
              @input=${(e: Event) => host._setUboForm({ edgeEvidence: (e.target as HTMLTextAreaElement).value })}
            ></textarea>
            <span class="field-hint">Deze notitie vervangt geen verwijzing naar het brondocument in stap 4.</span>
          </label>
          <div class="wwft-actions">
            <button class="btn-sm" type="submit">Node toevoegen</button>
          </div>
        </form>

        <h5>Relatie toevoegen</h5>
        <form class="wwft-grid" @submit=${host._uboAddEdge}>
          <div class="form-group">
            <label for="wwft-ubo-edge-from">Van</label>
            <select
              id="wwft-ubo-edge-from"
              .value=${host.uboForm.from}
              @change=${(e: Event) => host._setUboForm({ from: (e.target as HTMLSelectElement).value })}
            >
              <option value="">Kies een node</option>
              ${nodes.map((n) => html`<option value=${n.id}>${n.name}</option>`)}
            </select>
          </div>
          <div class="form-group">
            <label for="wwft-ubo-edge-to">Naar</label>
            <select
              id="wwft-ubo-edge-to"
              .value=${host.uboForm.to}
              @change=${(e: Event) => host._setUboForm({ to: (e.target as HTMLSelectElement).value })}
            >
              <option value="">Kies een node</option>
              ${nodes.map((n) => html`<option value=${n.id}>${n.name}</option>`)}
            </select>
          </div>
          <div class="form-group">
            <label for="wwft-ubo-edge-ownership">Eigendom %</label>
            <input
              id="wwft-ubo-edge-ownership"
              type="number"
              step="0.1"
              .value=${host.uboForm.edgeOwnership}
              @input=${(e: Event) => host._setUboForm({ edgeOwnership: (e.target as HTMLInputElement).value })}
            />
          </div>
          <div class="form-group">
            <label for="wwft-ubo-edge-control">Controle %</label>
            <input
              id="wwft-ubo-edge-control"
              type="number"
              step="0.1"
              .value=${host.uboForm.edgeControl}
              @input=${(e: Event) => host._setUboForm({ edgeControl: (e.target as HTMLInputElement).value })}
            />
          </div>
          <div class="form-group">
            <label for="wwft-ubo-edge-control-type">Controle via</label>
            <select
              id="wwft-ubo-edge-control-type"
              .value=${host.uboForm.edgeControlType}
              @change=${(e: Event) =>
                host._setUboForm({
                  edgeControlType: (e.target as HTMLSelectElement)
                    .value as UboForm['edgeControlType'],
                })}
            >
              ${CONTROL_TYPES.map(
                (t) => html`<option value=${t}>${WWFT_UBO_CONTROL_LABELS[t]}</option>`,
              )}
            </select>
          </div>
          <div class="wwft-actions">
            <button class="btn-sm" type="submit">Relatie toevoegen</button>
          </div>
        </form>

        <div class="wwft-actions">
          <button class="btn-sm" type="button" @click=${host._uboSave}>
            UBO-structuur opslaan
          </button>
        </div>

        ${renderUboRegister(host)}
      </div>
    `;
  }

/**
 * UBO-registercontrole (art. 4 lid 2, 10c Wwft): of het register is geraadpleegd,
 * met welke uitkomst, en bij een discrepantie of is teruggemeld aan de KvK.
 * Zonder controle blokkeert de goedkeuring voor een rechtspersoon.
 */
function renderUboRegister(host: WwftDetailHost) {
    const check = host.uboRegister ?? {};
    const outcome = check.outcome ?? '';
    return html`
      <div class="wwft-step-module wwft-ubo-register">
        <h5>UBO-register (art. 4 lid 2, 10c Wwft)</h5>
        <p class="field-hint">
          Leg vast of het UBO-register is geraadpleegd en met welke uitkomst. Bij een
          discrepantie hoort de terugmelding aan de KvK; zonder is de vastlegging
          onvolledig. Het eigen onderzoek blijft leidend.
        </p>
        <div class="wwft-grid">
          <div class="form-group">
            <label for="wwft-ubo-reg-method">Wijze van raadpleging</label>
            <select
              id="wwft-ubo-reg-method"
              .value=${check.method ?? ''}
              @change=${(e: Event) =>
                host._setUboRegister({ method: (e.target as HTMLSelectElement).value as WwftUboRegisterCheck['method'] })}
            >
              <option value="">Kies een wijze</option>
              <option value="raadpleging">Raadpleging</option>
              <option value="uittreksel">Uittreksel via de cliënt</option>
              <option value="bevestigingsbrief">Bevestigingsbrief</option>
            </select>
          </div>
          <div class="form-group">
            <label for="wwft-ubo-reg-checked-at">Geraadpleegd op</label>
            <input
              id="wwft-ubo-reg-checked-at"
              type="date"
              .value=${check.checked_at ?? ''}
              @input=${(e: Event) =>
                host._setUboRegister({ checked_at: (e.target as HTMLInputElement).value || null })}
            />
          </div>
          <div class="form-group">
            <label for="wwft-ubo-reg-source">Bron</label>
            <input
              id="wwft-ubo-reg-source"
              type="text"
              maxlength="255"
              placeholder="KvK-register, uittreksel van …"
              .value=${check.source ?? ''}
              @input=${(e: Event) =>
                host._setUboRegister({ source: (e.target as HTMLInputElement).value })}
            />
          </div>
          <div class="form-group">
            <label for="wwft-ubo-reg-outcome">Uitkomst</label>
            <select
              id="wwft-ubo-reg-outcome"
              .value=${outcome}
              @change=${(e: Event) =>
                host._setUboRegister({ outcome: (e.target as HTMLSelectElement).value as WwftUboRegisterCheck['outcome'] })}
            >
              <option value="">Kies een uitkomst</option>
              <option value="match">Overeenkomst met eigen onderzoek</option>
              <option value="no_registration">Geen registratie gevonden</option>
              <option value="discrepancy">Discrepantie met eigen onderzoek</option>
            </select>
          </div>
          ${outcome === 'discrepancy'
            ? html`
                <div class="form-group">
                  <label for="wwft-ubo-reg-discrepancy">Verschil met eigen onderzoek</label>
                  <textarea
                    id="wwft-ubo-reg-discrepancy"
                    rows="2"
                    .value=${check.discrepancy_details ?? ''}
                    @input=${(e: Event) =>
                      host._setUboRegister({
                        discrepancy_details: (e.target as HTMLTextAreaElement).value,
                      })}
                  ></textarea>
                </div>
                <div class="form-group">
                  <label for="wwft-ubo-reg-reported-at">Teruggemeld aan de KvK op</label>
                  <input
                    id="wwft-ubo-reg-reported-at"
                    type="date"
                    .value=${check.reported_to_kvk_at ?? ''}
                    @input=${(e: Event) =>
                      host._setUboRegister({
                        reported_to_kvk_at: (e.target as HTMLInputElement).value || null,
                      })}
                  />
                </div>
                <div class="form-group">
                  <label for="wwft-ubo-reg-kvk-ref">Kenmerk terugmelding</label>
                  <input
                    id="wwft-ubo-reg-kvk-ref"
                    type="text"
                    maxlength="120"
                    .value=${check.kvk_reference ?? ''}
                    @input=${(e: Event) =>
                      host._setUboRegister({ kvk_reference: (e.target as HTMLInputElement).value })}
                  />
                </div>
              `
            : ''}
          <div class="form-group">
            <label for="wwft-ubo-reg-notes">Notitie</label>
            <input
              id="wwft-ubo-reg-notes"
              type="text"
              maxlength="255"
              .value=${check.notes ?? ''}
              @input=${(e: Event) => host._setUboRegister({ notes: (e.target as HTMLInputElement).value })}
            />
          </div>
        </div>
        <div class="wwft-actions">
          <button class="btn-sm" type="button" @click=${host._saveUboRegister}>
            Registercontrole opslaan
          </button>
        </div>
      </div>
    `;
  }
