import { html, nothing } from 'lit';
import { formatDateNL, formatDateTimeNL } from '../utils.ts';
import {
  WWFT_STEPS,
  WWFT_STORAGE_FOLDER,
  WWFT_RISK_GROUPS,
  WWFT_RISK_FACTORS,
  WWFT_RISK_LABELS,
} from '../wwft.ts';
import type { WwftDossierDetail, WwftWorkflowSnapshot, WwftStepStatus } from '../wwft.ts';
import type { WwftDetailHost } from './wwft-detail-shared.ts';

export function renderSteps(host: WwftDetailHost, d: WwftDossierDetail) {
    const applicable = host._applicableStepNumbers();
    const excluded = WWFT_STEPS.filter((def) => !applicable.includes(def.number));
    const category = d.workflow?.client_category ?? 'rechtspersoon';
    return html`
      <section class="wwft-step-list">
        <h4>Onderzoekstappen</h4>
        <p class="field-hint">
          Bewaar al het bewijs in de vaste map ${WWFT_STORAGE_FOLDER}. Gebruik per
          stap de aangegeven bestandsnaam met het stapnummer als prefix. WWFT- en
          AMLR-stappen verwijzen naar dezelfde brongegevens in het dossier; de
          stapnotities hieronder verschillen per regime.
        </p>
        ${excluded.length > 0
          ? html`
              <div class="wwft-applicability-note" data-applicability-note>
                <p>
                  <strong>Niet van toepassing voor deze cliënt:</strong>
                  ${excluded.map((def) => def.title).join(', ')}.
                </p>
                <p class="field-hint">
                  ${category === 'eenmanszaak'
                    ? 'Een eenmanszaak heeft geen eigendoms- en zeggenschapsstructuur en geen tekenbevoegden naast de ondernemer; UBO-bepaling geldt alleen voor niet-natuurlijke personen. De KvK-controle en de overige stappen blijven van toepassing.'
                    : 'Voor een natuurlijke persoon geldt het cliëntenonderzoek via de identificatie en verificatie en de stappen hieronder; de structuurstappen (KvK, organogram, tekenbevoegden en UBO) gelden alleen voor entiteiten.'}
                </p>
              </div>
            `
          : ''}
        ${WWFT_STEPS.map((def) => {
          const step = d.steps.find((s) => s.step_number === def.number);
          if (!applicable.includes(def.number) || !step) return html``;
          return html`
            <details class="wwft-step" data-step-number=${def.number}>
              <summary>
                <span class="wwft-step-nr">${def.number}</span>
                <span class="wwft-step-title">${def.title}</span>
                <span class="w-badge w-step-${step.status}"
                  >${step.status === 'open'
                    ? 'Open'
                    : step.status === 'in_progress'
                      ? 'In onderzoek'
                      : 'Gereed'}</span
                >
              </summary>
              <div class="wwft-step-body">
                ${def.description ? html`<p class="field-hint">${def.description}</p>` : ''}
                ${def.amlr && host._regime === 'AMLR'
                  ? html`<p class="w-amlr">${def.amlr}</p>`
                  : ''}
                ${host._renderStepSpecificContent(def.number)}
                <div class="wwft-grid">
                  <div class="form-group">
                    <label for="wwft-step-${def.number}-status">Status</label>
                    <select
                      id="wwft-step-${def.number}-status"
                      .value=${step.status}
                      @change=${(e: Event) =>
                        host._setStep(def.number, {
                          status: (e.target as HTMLSelectElement)
                            .value as WwftStepStatus,
                        })}
                    >
                      <option value="open">Open</option>
                      <option value="in_progress">In onderzoek</option>
                      <option value="gereed">Gereed</option>
                    </select>
                  </div>
                  <div class="form-group">
                    <label for="wwft-step-${def.number}-reference">Bestandsnaam / bronverwijzing</label>
                    <input
                      id="wwft-step-${def.number}-reference"
                      type="text"
                      maxlength="255"
                      .value=${step.reference_detail ?? `P0 - WWFT\\${String(def.number).padStart(2, '0')} - ${def.title}`}
                      @input=${(e: Event) =>
                        host._setStep(def.number, {
                          reference_detail: (e.target as HTMLInputElement).value,
                        })}
                    />
                  </div>
                </div>
                <div class="form-group">
                  <label for="wwft-step-${def.number}-extra">${def.extraLabel ?? 'Extra gegevens'}</label>
                  <textarea
                    id="wwft-step-${def.number}-extra"
                    rows="2"
                    placeholder=${def.extraPlaceholder ?? ''}
                    .value=${(step.data?.extra as string) ?? ''}
                    @input=${(e: Event) =>
                      host._setStep(def.number, {
                        data: {
                          ...(step.data ?? {}),
                          extra: (e.target as HTMLTextAreaElement).value,
                        },
                      })}
                  ></textarea>
                </div>
                <div class="form-group">
                  <label for="wwft-step-${def.number}-notes">Opmerkingen</label>
                  <textarea
                    id="wwft-step-${def.number}-notes"
                    rows="2"
                    .value=${step.notes ?? ''}
                    @input=${(e: Event) =>
                      host._setStep(def.number, {
                        notes: (e.target as HTMLTextAreaElement).value,
                      })}
                  ></textarea>
                </div>
                ${step.completed_at
                  ? html`<p class="field-hint">
                      Afgerond op ${formatDateTimeNL(step.completed_at)}.
                    </p>`
                  : ''}
              </div>
            </details>
          `;
        })}
      </section>
    `;
  }

export function renderStepSpecificContent(host: WwftDetailHost, stepNumber: number) {
    const wf = host.draft?.workflow;
    switch (stepNumber) {
      case 4:
        return host._renderUbo();
      case 5:
        return html`
          <div class="wwft-step-module">
            <div class="form-group">
              <label for="wwft-purpose">Doel en aard van de zakelijke relatie</label>
              <textarea
                id="wwft-purpose"
                rows="3"
                maxlength="2000"
                .value=${host.draft?.purpose ?? ''}
                @input=${(e: Event) =>
                  host._setDraftField('purpose', (e.target as HTMLTextAreaElement).value)}
              ></textarea>
            </div>
          </div>
        `;
      case 6:
        return host._renderRiskAssessment();
      case 7:
        return html`
          <div class="wwft-step-module wwft-conclusion">
            <div class="form-group">
              <label for="wwft-conclusion">Conclusie</label>
              <textarea
                id="wwft-conclusion"
                rows="4"
                placeholder="Samenvatting van bevindingen en de conclusie van het cliëntenonderzoek."
                .value=${host.draft?.conclusion ?? ''}
                @input=${(e: Event) =>
                  host._setDraftField('conclusion', (e.target as HTMLTextAreaElement).value)}
              ></textarea>
            </div>
            <div class="form-group">
              <label for="wwft-decision">Beslissing</label>
              <textarea
                id="wwft-decision"
                rows="2"
                placeholder="Bijv. relatie aangegaan met standaard cliëntenonderzoek."
                .value=${host.draft?.decision ?? ''}
                @input=${(e: Event) =>
                  host._setDraftField('decision', (e.target as HTMLTextAreaElement).value)}
              ></textarea>
            </div>
            <div class="form-group">
              <label for="wwft-acceptance">Acceptatiebeslissing</label>
              <select
                id="wwft-acceptance"
                .value=${host.draft?.acceptance_decision ?? ''}
                @change=${(e: Event) =>
                  host._setDraftField(
                    'acceptance_decision',
                    (e.target as HTMLSelectElement).value as NonNullable<WwftDossierDetail['acceptance_decision']>,
                  )}
              >
                <option value="">Kies een besluit</option>
                <option value="accepteren">Accepteren</option>
                <option value="accepteren_met_maatregelen">Accepteren met maatregelen</option>
                <option value="weigeren">Weigeren</option>
                <option value="beeindigen">Beëindigen</option>
              </select>
              <p class="field-hint">
                "Onacceptabel" is geen risicoklasse maar een besluit. Weigeren of
                beëindigen zet de bijbehorende datum.
              </p>
            </div>
            <p class="field-hint">
              Dit dossier vormt het bewijsmateriaal voor de toezichthouder.
              Elke wijziging wordt daarnaast in het auditlog vastgelegd.
            </p>
          </div>
        `;
      case 8:
        return html`
          <div class="wwft-step-module wwft-review">
            <div class="form-group">
              <label for="wwft-last-review">Laatste reviewdatum</label>
              <input
                id="wwft-last-review"
                type="date"
                .value=${host.draft?.last_review_date ?? ''}
                @input=${(e: Event) =>
                  host._setDraftField('last_review_date', (e.target as HTMLInputElement).value)}
              />
              <p class="field-hint">
                Wanneer zijn de cliëntgegevens voor het laatst geactualiseerd?
                Deze datum is het anker voor de volgende review.
              </p>
            </div>
            <div class="form-group">
              <label for="wwft-last-review-reason">Reden van actualisatie</label>
              <textarea
                id="wwft-last-review-reason"
                rows="2"
                placeholder="Waarom zijn de gegevens geactualiseerd?"
                .value=${host.draft?.last_review_reason ?? ''}
                @input=${(e: Event) =>
                  host._setDraftField('last_review_reason', (e.target as HTMLTextAreaElement).value)}
              ></textarea>
              <p class="field-hint">
                Zonder reden is een actualisatie niet toetsbaar.
              </p>
            </div>
            <div class="form-group">
              <label for="wwft-next-review">Volgende review</label>
              <input
                id="wwft-next-review"
                type="date"
                readonly
                .value=${wf?.derived_review_date ?? ''}
              />
              <p class="field-hint">
                Wordt door het systeem bepaald: ${wf?.review_interval_months ?? 0} maanden
                na ${wf?.review_anchor_date ? formatDateNL(wf.review_anchor_date) : '—'} volgens het kantoorbeleid
                (hoog risico 1 jaar, normaal 2 jaar, laag 5 jaar).
                ${wf && !wf.review_in_policy
                  ? html`De opgeslagen datum (${wf?.next_review_date ? formatDateNL(wf.next_review_date) : 'geen'}) wijkt hiervan af
                      en wordt bij het opslaan gecorrigeerd.`
                  : ''}
              </p>
            </div>
          </div>
          ${renderMonitoringSignals(host)}
        `;
default:
        return nothing;
    }
  }

/**
 * Monitoringsignalen (art. 3 lid 10/11): wat is waargenomen, wat is ermee
 * gedaan en door wie. Signalen worden toegevoegd, niet vervangen.
 */
function renderMonitoringSignals(host: WwftDetailHost) {
    const signals = host.monitoringSignals ?? [];
    const count = host.draft?.workflow?.monitoring_signals_count ?? signals.length;
    return html`
      <div class="wwft-step-module wwft-monitoring">
        <h5>Monitoring (${count})</h5>
        <p class="field-hint">
          Voortdurend volgen van het risicoprofiel. Leg signalen en afwegingen
          vast, ook als niet wordt gemeld.
        </p>
        ${host.monitoringLoadError
          ? html`<p class="field-error" role="alert">
              Signalen konden niet worden geladen. Herlaad de pagina voordat u
              een conclusie trekt.
            </p>`
          : ''}
        ${signals.length === 0
          ? html`<p class="field-hint">Nog geen signalen vastgelegd.</p>`
          : html`
              <ul class="wwft-monitoring-list">
                ${signals.map(
                  (s) => html`
                    <li>
                      <strong>${s.signal_date ?? 'onbekende datum'}</strong>
                      ${s.type ? html` — ${s.type}` : ''}
                      ${s.description ? html`<p>${s.description}</p>` : ''}
                      ${s.follow_up ? html`<p class="field-hint">Actie: ${s.follow_up}</p>` : ''}
                    </li>
                  `,
                )}
              </ul>
            `}
        <form
          class="wwft-grid"
          @submit=${(e: Event) => {
            e.preventDefault();
            const form = e.target as HTMLFormElement;
            const data = new FormData(form);
            const signal = {
              signal_date: String(data.get('signal_date') ?? '') || null,
              type: String(data.get('type') ?? '').trim() || null,
              description: String(data.get('description') ?? '').trim() || null,
              follow_up: String(data.get('follow_up') ?? '').trim() || null,
            };
            if (!signal.type && !signal.description) return;
            void host._saveMonitoringSignal(signal).then(() => form.reset());
          }}
        >
          <div class="form-group">
            <label for="wwft-signal-date">Datum</label>
            <input id="wwft-signal-date" type="date" name="signal_date" />
          </div>
          <div class="form-group">
            <label for="wwft-signal-type">Type</label>
            <input id="wwft-signal-type" type="text" name="type" maxlength="120" placeholder="Bijv. transactieafwijking" />
          </div>
          <div class="form-group">
            <label for="wwft-signal-description">Beschrijving</label>
            <textarea id="wwft-signal-description" name="description" rows="2"></textarea>
          </div>
          <div class="form-group">
            <label for="wwft-signal-followup">Actie</label>
            <input id="wwft-signal-followup" type="text" name="follow_up" maxlength="255" placeholder="Bijv. herbeoordeling ingepland" />
          </div>
          <div class="wwft-actions form-group full">
            <button class="btn-sm" type="submit">Signaal vastleggen</button>
          </div>
        </form>
      </div>
    `;
  }

export function renderRiskAssessment(host: WwftDetailHost) {
    return html`
      <div class="wwft-step-module wwft-risk-assessment">
        <p class="field-hint">
          Vink de indicatoren aan die op deze relatie van toepassing zijn.
          Het systeem doet een voorstel. Je kunt de klasse daarna aanpassen.
        </p>

        ${host._override
          ? html`<p class="field-hint">Je wijkt af van het voorstel. <span class="field-hint">Uw reden: ${host.draft?.risk_reason ?? ''}</span></p>`
          : ''}

        ${WWFT_RISK_GROUPS.map(
          (group) => html`
            <div class="wwft-risk-group">
              <h5>${group.label}</h5>
              <div class="wwft-check-list">
                ${WWFT_RISK_FACTORS.filter((f) => f.group === group.key).map(
                  (f) => html`
                    <label class="wwft-check">
                      <input
                        type="checkbox"
                        .checked=${host.factors.includes(f.code)}
                        @change=${() => host._toggleFactor(f.code)}
                      />
                      <span class="checkmark" aria-hidden="true"></span>
                      <span>${f.label}</span>
                    </label>
                  `,
                )}
              </div>
            </div>
          `,
        )}

        ${host.factors.length === 0
          ? html`
              <label class="wwft-check">
                <input
                  type="checkbox"
                  data-risk-reviewed
                  .checked=${host.riskIndicatorsReviewed}
                  @change=${() => host._toggleRiskIndicatorsReviewed()}
                />
                <span class="checkmark" aria-hidden="true"></span>
                <span>
                  Alle indicatoren beoordeeld. Geen van deze indicatoren zijn van
                  toepassing.
                </span>
              </label>
            `
          : ''}

        <div class="wwft-risk-result">
          ${host._selectedFactorsDisplay()
            ? html`<p class="field-hint">${host._selectedFactorsDisplay()}. <em>Deze factoren bepalen het risicoprofiel.</em></p>`
            : ''}
          <div class="form-group">
            <label for="wwft-risk-class">Risicoklasse</label>
            <select
              id="wwft-risk-class"
              .value=${host.riskClassDraft}
              @change=${host._setRiskClass}
            >
              ${Object.entries(WWFT_RISK_LABELS).map(
                ([value, meta]) => html`<option value=${value}>${meta.label}</option>`,
              )}
            </select>
            <p class="field-hint">
              Voorstel van het systeem:
              <span class="w-badge ${WWFT_RISK_LABELS[host._suggested].cls}"
                >${WWFT_RISK_LABELS[host._suggested].label}</span
              >
              ${host._override ? ' — je wijkt af van dit voorstel.' : ''}
            </p>
          </div>
          ${host._override
            ? html`
                <div class="form-group">
                  <label for="wwft-risk-reason">Reden afwijking</label>
                  <input
                    id="wwft-risk-reason"
                    type="text"
                    maxlength="1000"
                    .value=${host.draft?.risk_reason ?? ''}
                    @input=${(e: Event) =>
                      host._setDraftField('risk_reason', (e.target as HTMLInputElement).value)}
                  />
                </div>
              `
            : ''}
          <div class="form-group">
            <label for="wwft-cdd-form">Vorm cliëntenonderzoek</label>
            <select
              id="wwft-cdd-form"
              .value=${host.draft?.cdd_form ?? ''}
              @change=${(e: Event) =>
                host._setDraftField(
                  'cdd_form',
                  (e.target as HTMLSelectElement).value as NonNullable<WwftDossierDetail['cdd_form']>,
                )}
            >
              <option value="">Kies een vorm</option>
              <option value="standaard">Standaard (art. 3 Wwft)</option>
              <option value="vereenvoudigd">Vereenvoudigd (art. 6 Wwft, alleen bij laag risico)</option>
              <option value="verscherpt">Verscherpt (art. 8 Wwft)</option>
            </select>
            <p class="field-hint">
              De vorm staat los van de risicoklasse: leg vast hoe diep het onderzoek
              ging. Vereenvoudigd mag alleen bij laag risico zonder verzwarende
              factoren; bij een verzwarende factor is verscherpt verplicht.
            </p>
          </div>
          <div class="form-group">
            <label for="wwft-cdd-form-reason">Motivering vorm</label>
            <textarea
              id="wwft-cdd-form-reason"
              rows="2"
              .value=${host.draft?.cdd_form_reason ?? ''}
              @input=${(e: Event) =>
                host._setDraftField('cdd_form_reason', (e.target as HTMLTextAreaElement).value)}
            ></textarea>
          </div>
          <div class="form-group">
            <label for="wwft-third-party-type">Cliëntenonderzoek door derden</label>
            <select
              id="wwft-third-party-type"
              .value=${host.draft?.cdd_third_party?.type ?? ''}
              @change=${(e: Event) => {
                const type = (e.target as HTMLSelectElement).value;
                if (type === '') host._setDraftField('cdd_third_party', null);
                else if (type === 'outsourcing' || type === 'reliance') {
                  host._patchThirdParty({ type });
                }
              }}
            >
              <option value="">Geen — volledig zelf uitgevoerd</option>
              <option value="outsourcing">Uitbesteed aan een derde</option>
              <option value="reliance">Overgenomen van een derde (reliance)</option>
            </select>
            <p class="field-hint">
              De eindverantwoordelijkheid blijft altijd bij het kantoor; leg
              vast op wie is gesteund en waarom.
            </p>
          </div>
          ${host.draft?.cdd_third_party
            ? html`
                <div class="form-group">
                  <label for="wwft-third-party-institution">Instelling</label>
                  <input
                    id="wwft-third-party-institution"
                    type="text"
                    maxlength="200"
                    placeholder="Welke instelling voerde het (deel)onderzoek uit"
                    .value=${host.draft.cdd_third_party.institution}
                    @input=${(e: Event) =>
                      host._patchThirdParty({
                        institution: (e.target as HTMLInputElement).value,
                      })}
                  />
                </div>
                <div class="form-group">
                  <label for="wwft-third-party-date">Datum</label>
                  <input
                    id="wwft-third-party-date"
                    type="date"
                    .value=${host.draft.cdd_third_party.date}
                    @input=${(e: Event) =>
                      host._patchThirdParty({
                        date: (e.target as HTMLInputElement).value,
                      })}
                  />
                </div>
                <div class="form-group">
                  <label for="wwft-third-party-motivation">Motivering</label>
                  <textarea
                    id="wwft-third-party-motivation"
                    rows="2"
                    placeholder="Waarom wordt op deze derde gesteund"
                    .value=${host.draft.cdd_third_party.motivation}
                    @input=${(e: Event) =>
                      host._patchThirdParty({
                        motivation: (e.target as HTMLTextAreaElement).value,
                      })}
                  ></textarea>
                </div>
                <div class="form-group">
                  <label for="wwft-third-party-responsible">Intern verantwoordelijke</label>
                  <select
                    id="wwft-third-party-responsible"
                    .value=${String(host.draft.cdd_third_party.responsibleId ?? '')}
                    @change=${(e: Event) => {
                      const raw = (e.target as HTMLSelectElement).value;
                      host._patchThirdParty({
                        responsibleId: raw === '' ? null : Number(raw),
                      });
                    }}
                  >
                    <option value="">Geen</option>
                    ${host.users.map((u) => html`<option value=${u.id}>${u.name}</option>`)}
                  </select>
                </div>
              `
            : nothing}
        </div>
      </div>
    `;
  }

export function renderWorkflow(host: WwftDetailHost, d: WwftDossierDetail) {
    const wf = d.workflow;
    if (!wf) return nothing;
    const applicable = wf.applicable_steps?.length ? wf.applicable_steps : WWFT_STEPS.map((s) => s.number);
    const completedSteps = Math.max(0, applicable.length - wf.missing_steps.length);
    const openSteps = wf.missing_steps
      .map((stepNumber) => WWFT_STEPS.find((step) => step.number === stepNumber)?.title ?? `Stap ${stepNumber}`)
      .join(', ');
    const additionalBlockers = wf.approval_blocked_reasons.filter(
      (reason) =>
        !/^Alle (toepasselijke |\d+ )?stappen dienen gereed te zijn/i.test(reason) &&
        !(wf.blocking_measures.length > 0 && /^Niet alle verplichte maatregelen zijn afgerond/i.test(reason)),
    );
    // Teller = het aantal regels dat de gebruiker onder 'Openstaande punten'
    // ziet. De openstaande stappen staan daar als één regel, dus die tellen
    // als 1; elk overig blokkadepunt als één regel. De vorige telling sommeerde
    // het aantal openstaande stappen bij de overige blokkades, waardoor bij
    // "0 van 8 stappen afgerond" een teller van 13 boven 8 stappen verscheen.
    const blockerCount =
      Number(wf.missing_steps.length > 0) +
      additionalBlockers.length +
      wf.blocking_measures.length +
      wf.open_cdd_failures.length +
      Number(wf.review_due);
    /**
     * Drie toestanden in plaats van twee. Een vers, leeg dossier is géén
     * blokkade: het is het normale begin van het onderzoek. Alleen blokkades
     * die zich niet vanzelf oplossen (verstreken reviewdatum, vereiste tweede
     * beoordeling, ontbrekende senior-goedkeuring, open CDD-failures) krijgen
     * de alarmerende 'Systeemblokkade'; de rest is werk dat nog gedaan moet
     * worden en heet 'In opbouw'.
     */
    const hardBlocked =
      wf.review_due ||
      wf.open_cdd_failures.length > 0 ||
      wf.approval_blocked_reasons.some((reason) =>
        /tweede beoordelaar is verplicht|reviewer mag niet dezelfde persoon zijn|senior-goedkeuring ontbreekt/i.test(
          reason,
        ),
      );
    const badge = wf.approval_ready
      ? { cls: 'is-ready', label: 'Geen systeemblokkade' }
      : hardBlocked
        ? { cls: 'is-blocked', label: 'Systeemblokkade' }
        : { cls: 'is-draft', label: 'In opbouw' };
    return html`
      <section class="wwft-workflow-summary ${badge.cls}">
        <div class="wwft-workflow-heading">
          <h4>Goedkeuringscheck</h4>
          <span class="wwft-workflow-status">${badge.label}</span>
        </div>
        <div class="wwft-workflow-progress">
          <strong>${completedSteps} van ${applicable.length} stappen afgerond</strong>
          <div class="w-progress" aria-hidden="true">
            <span style="width:${Math.round((completedSteps / applicable.length) * 100)}%"></span>
          </div>
        </div>
        ${!wf.approval_ready
          ? html`
              <details class="wwft-workflow-details">
                <summary>Openstaande punten (${blockerCount})</summary>
                <div class="wwft-workflow-blockers">
                  <ul>
                    ${wf.missing_steps.length > 0
                      ? html`<li><strong>Nog af te ronden:</strong> ${openSteps}</li>`
                      : ''}
                    ${additionalBlockers.map(
                      (reason) => html`<li>${reason}</li>`,
                    )}
                    ${wf.blocking_measures.map(
                      (measure) => html`<li>${measure.label ?? measure.measure_id ?? measure.type} — ${measure.status ?? 'Open'}</li>`,
                    )}
                    ${wf.open_cdd_failures.map(
                      (failure) => html`<li>
                        Openstaand CDD-onderzoekspunt: ${failure.type ?? failure.failure_id ?? ''}
                        <button
                          class="btn-sm"
                          type="button"
                          @click=${() =>
                            void host._registerSuspicion(
                              'failed_cdd',
                              failure.failure_id ?? undefined,
                            )}
                        >
                          Melding registreren
                        </button>
                      </li>`,
                    )}
                    ${wf.review_due
                      ? html`<li>De reviewdatum is verstreken; herbeoordeling is nodig.</li>`
                      : ''}
                  </ul>
                </div>
              </details>
            `
          : html`<p class="wwft-workflow-ready">Er zijn geen blokkades geregistreerd in het systeem.</p>`}
        ${host._renderRetention(wf, d.dossier_status)}
      </section>
    `;
  }

export function renderRetention(host: WwftDetailHost, wf: WwftWorkflowSnapshot, dossierStatus: string) {
    const retention = wf.retention;
    if (!retention) return nothing;
    const years = retention.policy_years;
    if (!retention.eligible) {
      if (dossierStatus !== 'geweigerd') return nothing;
      return html`<p class="wwft-retention is-due">
        Het dossier is geweigerd, maar de datum van de weigering ontbreekt.
        Zonder die datum kan de bewaartermijn van ${years} jaar niet worden
        berekend.
      </p>`;
    }
    const basis = retention.basis === 'relationship_refused_at' ? 'geweigerd' : 'beëindigd';
    if (retention.overdue) {
      return html`<p class="wwft-retention is-overdue">
        <strong>Bewaartermijn verstreken op
          ${formatDateNL(retention.retention_until ?? '')}</strong
        >
        (${years} jaar na ${basis} op ${formatDateNL(retention.base_date ?? '')}).
        Er is niets verwijderd of geanonimiseerd; leg een bewaarbesluit vast voordat
        gegevens worden verwijderd.
      </p>`;
    }
    const days = retention.days_remaining ?? 0;
    const urgency = days <= 30 ? 'is-due' : 'is-active';
    return html`<p class="wwft-retention ${urgency}">
      Bewaartermijn loopt af op ${formatDateNL(retention.retention_until ?? '')}
      (${years} jaar na ${basis} op ${formatDateNL(retention.base_date ?? '')}, over ${days}
      ${days === 1 ? 'dag' : 'dagen'}).
    </p>`;
  }
