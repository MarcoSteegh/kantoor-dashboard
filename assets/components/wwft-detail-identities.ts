import { html } from 'lit';
import { showNotice } from '../render.ts';
import { formatDateNL } from '../utils.ts';
import {
  notifyWwftChanged,
  saveWwftIdentityVerifications,
  WWFT_IDENTITY_ROLE_LABELS,
  WWFT_IDENTITY_DOCUMENT_TYPE_LABELS,
  WWFT_IDENTITY_GENDER_LABELS,
} from '../wwft.ts';
import type {
  WwftIdentityVerification,
  WwftIdentityRole,
  WwftIdentityDocumentType,
  WwftIdentityGender,
} from '../wwft.ts';
import type { WwftDetailHost } from './wwft-detail-shared.ts';

export function setIdentityField(host: WwftDetailHost, index: number, field: keyof WwftIdentityVerification, value: string): void {
    const person = host.identities[index];
    if (!person) return;
    const next = [...host.identities];
    next[index] = { ...person, [field]: value };
    host.identities = next;
  }

export function addIdentity(host: WwftDetailHost): void {
    host.identities = [
      ...host.identities,
      {
        role: 'CLIENT',
        fullName: '',
        documentType: 'PASSPORT',
        documentNumber: '',
        documentValidUntil: '',
        identifiedAt: new Date().toISOString().slice(0, 10),
      },
    ];
  }

export function removeIdentity(host: WwftDetailHost, index: number): void {
    host.identities = host.identities.filter((_, i) => i !== index);
  }

export async function saveIdentities(host: WwftDetailHost): Promise<void> {
    if (host.identitySaving) return;
    host.identitySaving = true;
    try {
      await saveWwftIdentityVerifications(host.dossierId, host.identities);
      showNotice('Identificatie en verificatie opgeslagen.', 'success');
      notifyWwftChanged();
      await host._load();
    } catch (err) {
      showNotice(
        err instanceof Error ? err.message : 'Identificatie en verificatie opslaan mislukt.',
        'error',
      );
    } finally {
      host.identitySaving = false;
    }
  }

export function renderIdentities(host: WwftDetailHost) {
    const wf = host.draft?.workflow;
    const expiredCount = host.identities.filter((person) => person.documentExpired).length;
    const roles = Object.keys(WWFT_IDENTITY_ROLE_LABELS) as WwftIdentityRole[];
    const documentTypes = Object.keys(
      WWFT_IDENTITY_DOCUMENT_TYPE_LABELS,
    ) as WwftIdentityDocumentType[];
    const genders = Object.keys(WWFT_IDENTITY_GENDER_LABELS) as WwftIdentityGender[];
    return html`
      <section class="wwft-identity-section">
        <h4>Identificatie en verificatie</h4>
        <p class="field-hint">
          Leg per natuurlijk persoon vast wie het is en op welk identiteitsbewijs
          dat is vastgesteld (art. 10-13 WWFT). Vakken met een * zijn verplicht;
          rol en bewijssoort staan via de keuzelijst altijd ingesteld. Minstens
          één registratie is vereist om dit dossier goed te keuren. Een verlopen
          bewijs blokkeert goedkeuring. Een BSN wordt hier bewust niet
          vastgelegd: dat is geen WWFT-identificatie-eis en als nationaal
          identificatienummer hoort het (gevoelige persoonsgegevens) alleen
          buiten dit dossier.
        </p>
        ${host.identityLoadError
          ? html`<p class="field-error" role="alert">
              Identificatiegegevens konden niet worden geladen. Zonder deze lijst
              is niet vast te stellen of de cliënt is geïdentificeerd. Herlaad de
              pagina voordat u een conclusie treft.
            </p>`
          : ''}
        ${host.identities.length === 0
          ? html`<p class="field-hint">
              Nog geen persoon geïdentificeerd.
            </p>`
          : html`
              <ul class="wwft-identity-list">
                ${host.identities.map((person, index) => host._renderIdentityRow(person, index, roles, documentTypes, genders))}
              </ul>
            `}
        ${expiredCount > 0
          ? html`<p class="field-error" role="alert">
              ${expiredCount === 1
                ? 'Er is een identiteitsbewijs verlopen.'
                : `Er zijn ${expiredCount} identiteitsbewijzen verlopen.`}
              Leg de heridentificatie vast voordat u het dossier goedkeurt.
            </p>`
          : ''}
        ${(host.draft?.risk_class ?? '') === 'hoog' && (wf?.remote_identifications ?? []).length > 0
          ? html`<p class="field-hint" role="note">
              Let op: ${wf?.remote_identifications?.map((entry) => entry.full_name).join(', ')}
              is op afstand geïdentificeerd toen het risico lager was
              ingeschat. Herbeoordeel of identificatie op afstand nog passend
              is; dit blokkeert de goedkeuring niet.
            </p>`
          : ''}
        <div class="wwft-identity-actions">
          <button type="button" class="btn-sm" @click=${() => host._addIdentity()}>
            Persoon toevoegen
          </button>
          <button
            type="button"
            class="btn-sm btn-primary"
            ?disabled=${host.identitySaving || host.identityLoadError}
            @click=${() => void host._saveIdentities()}
          >
            ${host.identitySaving ? 'Bezig…' : 'Identificatie opslaan'}
          </button>
        </div>
        ${wf?.identity_verifications?.length
          ? html`<p class="field-hint">
              ${wf.identity_verifications.length === 1
                ? '1 persoon'
                : `${wf.identity_verifications.length} personen`}
              vastgelegd in het dossier. Een dossier kan niet worden goedgekeurd
              zonder vastgelegde identificatie.
            </p>`
          : html`<p class="field-hint">
              Het dossier bevat nog geen vastgelegde identificatie en kan daarom
              niet worden goedgekeurd.
            </p>`}
      </section>
    `;
  }

export function renderIdentityRow(host: WwftDetailHost, person: WwftIdentityVerification, index: number, roles: WwftIdentityRole[], documentTypes: WwftIdentityDocumentType[], genders: WwftIdentityGender[]) {
    const set = (field: keyof WwftIdentityVerification) => (e: Event) =>
      host._setIdentityField(index, field, (e.target as HTMLInputElement).value);
    const label = person.fullName?.trim() || `Persoon ${index + 1}`;
    const isPersisted = Boolean(person.personKey);
    const badgeText = person.documentExpired
      ? 'Bewijs verlopen'
      : isPersisted
        ? 'Vastgelegd'
        : 'Nog niet opgeslagen';
    return html`
      <li class="wwft-identity-item${person.documentExpired ? ' is-expired' : ''}">
        <details ?open=${person.documentExpired}>
          <summary>
            <span class="wwft-identity-name">${label}</span>
            <span class="w-badge w-step-${person.documentExpired ? 'blocked' : isPersisted ? 'gereed' : 'open'}"
              >${badgeText}</span
            >
          </summary>
          <div class="wwft-step-body">
            ${person.documentExpired
              ? html`<p class="field-error" role="alert">
                  Het identiteitsbewijs is verlopen op
                  ${formatDateNL(person.documentValidUntil)}. Leg een
                  heridentificatie vast.
                </p>`
              : ''}
            <div class="wwft-grid">
              <div class="form-group">
                <label for="wwft-identity-role-${index}">Rol</label>
                <select
                  id="wwft-identity-role-${index}"
                  .value=${person.role}
                  @change=${set('role')}
                >
                  ${roles.map(
                    (role) =>
                      html`<option value=${role}>${WWFT_IDENTITY_ROLE_LABELS[role]}</option>`,
                  )}
                </select>
              </div>
              <div class="form-group">
                <label for="wwft-identity-name-${index}">Voornamen en achternaam *</label>
                <input
                  id="wwft-identity-name-${index}"
                  type="text"
                  maxlength="200"
                  autocomplete="off"
                  required
                  .value=${person.fullName}
                  @input=${set('fullName')}
                />
              </div>
              <div class="form-group">
                <label for="wwft-identity-birthdate-${index}">Geboortedatum</label>
                <input
                  id="wwft-identity-birthdate-${index}"
                  type="date"
                  .value=${person.birthDate ?? ''}
                  @input=${set('birthDate')}
                />
              </div>
              <div class="form-group">
                <label for="wwft-identity-birthplace-${index}">Geboorteplaats</label>
                <input
                  id="wwft-identity-birthplace-${index}"
                  type="text"
                  maxlength="120"
                  autocomplete="off"
                  .value=${person.birthPlace ?? ''}
                  @input=${set('birthPlace')}
                />
              </div>
              <div class="form-group">
                <label for="wwft-identity-gender-${index}">Geslacht</label>
                <select
                  id="wwft-identity-gender-${index}"
                  .value=${person.gender ?? ''}
                  @change=${set('gender')}
                >
                  <option value="">Niet vastgelegd</option>
                  ${genders.map(
                    (gender) =>
                      html`<option value=${gender}>${WWFT_IDENTITY_GENDER_LABELS[gender]}</option>`,
                  )}
                </select>
              </div>
              <div class="form-group">
                <label for="wwft-identity-nationality-${index}">Nationaliteit</label>
                <input
                  id="wwft-identity-nationality-${index}"
                  type="text"
                  maxlength="120"
                  autocomplete="off"
                  .value=${person.nationality ?? ''}
                  @input=${set('nationality')}
                />
              </div>
              <div class="form-group">
                <label for="wwft-identity-address-${index}">Adres</label>
                <input
                  id="wwft-identity-address-${index}"
                  type="text"
                  maxlength="255"
                  autocomplete="off"
                  .value=${person.addressLine ?? ''}
                  @input=${set('addressLine')}
                />
              </div>
              <div class="form-group">
                <label for="wwft-identity-postal-${index}">Postcode</label>
                <input
                  id="wwft-identity-postal-${index}"
                  type="text"
                  maxlength="20"
                  autocomplete="off"
                  .value=${person.postalCode ?? ''}
                  @input=${set('postalCode')}
                />
              </div>
              <div class="form-group">
                <label for="wwft-identity-city-${index}">Woonplaats</label>
                <input
                  id="wwft-identity-city-${index}"
                  type="text"
                  maxlength="120"
                  autocomplete="off"
                  .value=${person.city ?? ''}
                  @input=${set('city')}
                />
              </div>
              <div class="form-group">
                <label for="wwft-identity-phone-fixed-${index}">Telefoonnummer vast</label>
                <input
                  id="wwft-identity-phone-fixed-${index}"
                  type="text"
                  maxlength="40"
                  autocomplete="off"
                  .value=${person.phoneFixed ?? ''}
                  @input=${set('phoneFixed')}
                />
              </div>
              <div class="form-group">
                <label for="wwft-identity-phone-mobile-${index}">Telefoonnummer mobiel</label>
                <input
                  id="wwft-identity-phone-mobile-${index}"
                  type="text"
                  maxlength="40"
                  autocomplete="off"
                  .value=${person.phoneMobile ?? ''}
                  @input=${set('phoneMobile')}
                />
              </div>
              <div class="form-group">
                <label for="wwft-identity-email-${index}">E-mailadres</label>
                <input
                  id="wwft-identity-email-${index}"
                  type="email"
                  maxlength="254"
                  autocomplete="off"
                  .value=${person.email ?? ''}
                  @input=${set('email')}
                />
              </div>
              <div class="form-group">
                <label for="wwft-identity-method-${index}">Wijze van verificatie</label>
                <input
                  id="wwft-identity-method-${index}"
                  type="text"
                  maxlength="120"
                  autocomplete="off"
                  .value=${person.verificationMethod ?? ''}
                  @input=${set('verificationMethod')}
                />
              </div>
              <div class="form-group">
                <label for="wwft-identity-doctype-${index}">Aard identiteitsbewijs</label>
                <select
                  id="wwft-identity-doctype-${index}"
                  .value=${person.documentType}
                  @change=${set('documentType')}
                >
                  ${documentTypes.map(
                    (type) =>
                      html`<option value=${type}>${WWFT_IDENTITY_DOCUMENT_TYPE_LABELS[type]}</option>`,
                  )}
                </select>
              </div>
              <div class="form-group">
                <label for="wwft-identity-docnumber-${index}">Nummer identiteitsbewijs *</label>
                <input
                  id="wwft-identity-docnumber-${index}"
                  type="text"
                  maxlength="100"
                  autocomplete="off"
                  required
                  .value=${person.documentNumber}
                  @input=${set('documentNumber')}
                />
              </div>
              <div class="form-group">
                <label for="wwft-identity-docissued-${index}">Afgiftedatum</label>
                <input
                  id="wwft-identity-docissued-${index}"
                  type="date"
                  .value=${person.documentIssueDate ?? ''}
                  @input=${set('documentIssueDate')}
                />
              </div>
              <div class="form-group">
                <label for="wwft-identity-docplace-${index}">Plaats van afgifte</label>
                <input
                  id="wwft-identity-docplace-${index}"
                  type="text"
                  maxlength="120"
                  autocomplete="off"
                  .value=${person.documentIssuePlace ?? ''}
                  @input=${set('documentIssuePlace')}
                />
              </div>
              <div class="form-group">
                <label for="wwft-identity-docvalid-${index}">
                  Geldigheid identiteitsbewijs *
                </label>
                <input
                  id="wwft-identity-docvalid-${index}"
                  type="date"
                  required
                  .value=${person.documentValidUntil ?? ''}
                  @input=${set('documentValidUntil')}
                />
              </div>
              <div class="form-group">
                <label for="wwft-identity-identified-${index}">Datum identificatie *</label>
                <input
                  id="wwft-identity-identified-${index}"
                  type="date"
                  required
                  .value=${person.identifiedAt ?? ''}
                  @input=${set('identifiedAt')}
                />
              </div>
              <div class="form-group">
                <label for="wwft-identity-evidence-${index}">Bewijsverwijzing</label>
                <input
                  id="wwft-identity-evidence-${index}"
                  type="text"
                  maxlength="255"
                  autocomplete="off"
                  placeholder="Map of document in het dossier"
                  .value=${person.evidenceReference ?? ''}
                  @input=${set('evidenceReference')}
                />
              </div>
              <div class="form-group">
                <label for="wwft-identity-idmode-${index}">Wijze van identificatie</label>
                <select
                  id="wwft-identity-idmode-${index}"
                  .value=${person.identificationMode ?? ''}
                  @change=${set('identificationMode')}
                >
                  <option value="">Niet vastgelegd</option>
                  <option value="in_person">In persoon</option>
                  <option value="remote">Op afstand</option>
                  <option value="taken_over">Overgenomen van een derde</option>
                </select>
                <p class="field-hint">
                  Op afstand mag alleen bij laag of normaal risico; bij
                  overname is een reden verplicht.
                </p>
              </div>
              ${person.identificationMode === 'taken_over'
                ? html`<div class="form-group">
                    <label for="wwft-identity-modereason-${index}">Reden van overname *</label>
                    <input
                      id="wwft-identity-modereason-${index}"
                      type="text"
                      maxlength="500"
                      autocomplete="off"
                      placeholder="Waarom is deze identificatie overgenomen"
                      .value=${person.modeReason ?? ''}
                      @input=${set('modeReason')}
                    />
                  </div>`
                : ''}
            </div>
            <div class="wwft-identity-actions">
              <button
                type="button"
                class="btn-sm btn-danger"
                @click=${() => host._removeIdentity(index)}
              >
                Persoon verwijderen
              </button>
              ${person.identifiedBy
                ? html`<p class="field-hint">
                    Geïdentificeerd door gebruiker #${person.identifiedBy} op
                    ${formatDateNL(person.identifiedAt)}.
                  </p>`
                : ''}
            </div>
          </div>
        </details>
      </li>
    `;
  }
