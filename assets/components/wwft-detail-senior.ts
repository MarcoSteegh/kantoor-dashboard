import { html, nothing } from 'lit';
import { formatDateTimeNL } from '../utils.ts';
import { store } from '../store.ts';
import type { WwftDetailHost } from './wwft-detail-shared.ts';

export function renderSeniorApprovals(host: WwftDetailHost) {
    const measures = host.mandatoryMeasures.filter((measure) => measure.requiresSeniorApproval);
    if (measures.length === 0) return nothing;
    const canApprove = store.currentUser?.role === 'senior_goedkeurder';
    return html`
      <section class="wwft-senior-approvals">
        <h4>Senior-goedkeuring</h4>
        ${measures.map((measure) => {
          const approval = measure.seniorApproval;
          const approverName = approval
            ? host.users.find((user) => user.id === approval.approvedBy)?.name ?? `Gebruiker #${approval.approvedBy}`
            : '';
          return html`
            <div class="wwft-senior-approval-item">
              <strong>${measure.label}</strong>
              ${approval
                ? html`<p>Goedgekeurd door ${approverName} op ${formatDateTimeNL(approval.approvedAt)}.</p>
                    <p class="field-hint">Toelichting: ${approval.note}</p>`
                : html`<p class="field-hint">Senior-goedkeuring vereist voor deze maatregel.</p>`}
              ${!approval && canApprove
                ? html`
                    <div class="form-group">
                      <label for="senior-approval-${measure.measureId}">Toelichting</label>
                      <textarea
                        id="senior-approval-${measure.measureId}"
                        rows="2"
                        maxlength="2000"
                        .value=${host.seniorApprovalNotes[measure.measureId] ?? ''}
                        @input=${(e: Event) =>
                          host._setSeniorApprovalNote(
                            measure.measureId,
                            (e.target as HTMLTextAreaElement).value,
                          )}
                      ></textarea>
                    </div>
                    <button
                      class="btn-sm"
                      type="button"
                      ?disabled=${!(host.seniorApprovalNotes[measure.measureId] ?? '').trim()}
                      @click=${() => void host._approveSeniorMeasure(measure.measureId)}
                    >
                      Goedkeuren als senior
                    </button>
                  `
                : ''}
            </div>
          `;
        })}
      </section>
    `;
  }
