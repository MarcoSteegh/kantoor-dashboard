/**
 * Cliënten: recent bezoek, formulier, gelijke-namencontrole en opslaan.
 */
import type { HTMLKcClientDetailElement } from './planning-elements.ts';
import { API_BASE } from './config.ts';
import { apiRequest } from './api.ts';
import { byId } from './dom.ts';
import { escapeText } from './utils.ts';
import { refreshPlanning } from './planning-views.ts';
import { required, maxLength, email, dateFormat, validate } from './validate.ts';
import { showModal, hideModal, clearModalGuard } from './modal.ts';
import { showNotice, apiCall } from './render.ts';
import { store } from './store.ts';
import type { PlanningItem } from './store.ts';
import { planningCard } from './planning-status.ts';

const RECENT_CLIENTS_KEY = 'recentClientIds';

const RECENT_CLIENTS_MAX = 5;

function trackRecentClient(clientId: number): void {
  let stored: number[];
  try {
    stored = JSON.parse(
      localStorage.getItem(RECENT_CLIENTS_KEY) || '[]',
    ) as number[];
    if (!Array.isArray(stored)) stored = [];
  } catch {
    stored = [];
  }
  const filtered = stored.filter((id) => id !== clientId);
  filtered.unshift(clientId);
  localStorage.setItem(
    RECENT_CLIENTS_KEY,
    JSON.stringify(filtered.slice(0, RECENT_CLIENTS_MAX)),
  );
}

export function openClientModal(clientId?: number) {
  const client = clientId
    ? store.planningClients.find((c) => c.id === clientId)
    : null;
  const idEl = byId<HTMLInputElement>('client-modal-id');
  if (idEl) idEl.value = client ? String(client.id) : '';
  const nameEl = byId<HTMLInputElement>('client-name');
  if (nameEl) nameEl.value = client ? client.name : '';
  const numEl = byId<HTMLInputElement>('client-number');
  if (numEl) numEl.value = client?.client_number || '';
  const lfEl = byId<HTMLSelectElement>('client-legal-form');
  if (lfEl) lfEl.value = client?.legal_form || '';
  const btwEl = byId<HTMLSelectElement>('client-btw-regime');
  if (btwEl) btwEl.value = client?.btw_regime || 'quarter';
  const bdEl = byId<HTMLInputElement>('client-birthdate');
  if (bdEl) bdEl.value = client?.birthdate || '';
  const ct = client?.contacts?.[0];
  const cnEl = byId<HTMLInputElement>('client-contact-name');
  if (cnEl) cnEl.value = ct?.name || '';
  const ceEl = byId<HTMLInputElement>('client-contact-email');
  if (ceEl) ceEl.value = ct?.email || '';
  const cpEl = byId<HTMLInputElement>('client-contact-phone');
  if (cpEl) cpEl.value = ct?.phone || '';
  const crEl = byId<HTMLInputElement>('client-contact-role');
  if (crEl) crEl.value = ct?.role || '';
  const titleEl = byId<HTMLHeadingElement>('client-modal-title');
  if (titleEl) titleEl.textContent = client ? 'Klant bewerken' : 'Nieuwe klant';
  showModal('client-modal');
}

function showSimilarClientsWarning(
  similar: Array<{ id: number; name: string; similarity: number }>,
  newName: string,
): Promise<boolean> {
  const listEl = document.getElementById('similar-clients-list');
  if (listEl) {
    listEl.innerHTML = `<p>Er lijkt al een klant te bestaan met een vergelijkbare naam:</p><ul class="similar-clients-list">${similar.map((s) => `<li><strong>${escapeText(s.name)}</strong> (${Math.round(s.similarity * 100)}% gelijk)</li>`).join('')}</ul><p>Weet je zeker dat je "${escapeText(newName)}" wilt toevoegen?</p>`;
  }
  showModal('similar-clients-modal');
  return new Promise<boolean>((resolve) => {
    store.pendingSimilarResolve = resolve;
  });
}

const SIMILAR_ALLOW_KEY = 'similar-clients-always-allow';

function getSimilarAllowList(): string[] {
  try {
    const raw = localStorage.getItem(SIMILAR_ALLOW_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed)
      ? parsed.map((n) => String(n).toLowerCase())
      : [];
  } catch {
    return [];
  }
}

function addSimilarAllowName(name: string): void {
  const list = getSimilarAllowList();
  const lower = name.toLowerCase();
  if (!list.includes(lower)) {
    list.push(lower);
    localStorage.setItem(SIMILAR_ALLOW_KEY, JSON.stringify(list));
  }
}

export function resolveSimilar(value: boolean): void {
  hideModal('similar-clients-modal');
  if (store.pendingSimilarResolve) store.pendingSimilarResolve(value);
  store.pendingSimilarResolve = null;
}

export async function saveClient() {
  const id = byId<HTMLInputElement>('client-modal-id')?.value || '';
  const name = byId<HTMLInputElement>('client-name')?.value.trim() || '';
  const clientNumber =
    byId<HTMLInputElement>('client-number')?.value.trim() || '';
  const legalForm = byId<HTMLSelectElement>('client-legal-form')?.value || '';
  const btwRegime = (byId<HTMLSelectElement>('client-btw-regime')?.value || 'quarter') as 'none'|'month'|'quarter'|'year';
  const contactName =
    byId<HTMLInputElement>('client-contact-name')?.value.trim() || '';
  const contactEmail =
    byId<HTMLInputElement>('client-contact-email')?.value.trim() || '';
  const contactPhone =
    byId<HTMLInputElement>('client-contact-phone')?.value.trim() || '';
  const contactRole =
    byId<HTMLInputElement>('client-contact-role')?.value.trim() || '';
  const birthdate = byId<HTMLInputElement>('client-birthdate')?.value || null;

  if (
    !validate(
      showNotice,
      () => required(name, 'Klantnaam'),
      () => maxLength(name, 200, 'Klantnaam'),
      () => maxLength(clientNumber, 20, 'Klantnummer'),
      () => email(contactEmail, 'Contactpersoon'),
      () => dateFormat(birthdate || '', 'Geboortedatum'),
    )
  )
    return;

  await apiCall(
    async () => {
      const body: Record<string, unknown> = {
        name,
        client_number: clientNumber || null,
        birthdate,
        legal_form: legalForm || null,
        btw_regime: btwRegime,
      };
      if (id) {
        if (contactName) {
          body.contacts = [
            {
              name: contactName,
              email: contactEmail,
              phone: contactPhone,
              role: contactRole,
            },
          ];
        }
        await apiRequest('PUT', `${API_BASE}/api/clients.php?id=${id}`, body);
      } else {
        if (contactName) {
          body.contacts = [
            {
              name: contactName,
              email: contactEmail,
              phone: contactPhone,
              role: contactRole,
            },
          ];
        }
        const alwaysAllow = getSimilarAllowList().includes(name.toLowerCase());
        const result = await apiRequest<{
          similar_clients?: Array<{
            id: number;
            name: string;
            similarity: number;
          }>;
        }>(
          'POST',
          `${API_BASE}/api/clients.php`,
          alwaysAllow ? { ...body, force: true } : body,
        );
        if (result.ok && !alwaysAllow && result.data?.similar_clients?.length) {
          const confirmed = await showSimilarClientsWarning(
            result.data.similar_clients,
            name,
          );
          if (!confirmed) return;
          const alwaysEl = byId<HTMLInputElement>('similar-always-allow');
          if (alwaysEl?.checked) addSimilarAllowName(name);
          body.force = true;
          await apiRequest('POST', `${API_BASE}/api/clients.php`, body);
        }
      }
      await refreshPlanning();
      clearModalGuard('client-modal');
      hideModal('client-modal');
    },
    'opslaan klant',
    'Klant opgeslagen.',
  );
}

export async function viewClient(
  clientId: number,
  skipShow?: boolean,
  showAllYears?: boolean,
) {
  const client = store.planningClients.find((c) => c.id === clientId);
  if (!client) return;
  trackRecentClient(clientId);
  const currentYear = Number(store.planningYear);
  let items: PlanningItem[];
  if (showAllYears) {
    // Alle jaren van deze klant (bijv. Q4 2026 + Q1..Q4 2027 in één overzicht).
    const res = await apiRequest<PlanningItem[]>(
      'GET',
      `${API_BASE}/api/planning.php?action=list&client_id=${clientId}`,
    );
    items = (res.data || []).map(planningCard);
  } else {
    items = store.planningItems.filter(
      (pi) => pi.client_id === clientId && Number(pi.year) === currentYear,
    );
  }
  items.sort((a, b) => (a.deadline || '').localeCompare(b.deadline || ''));

  const el = byId<HTMLKcClientDetailElement>('client-detail-content');
  if (!el) return;
  el.client = client;
  el.planningItems = items;
  el.planningYear = currentYear;
  el.showAllYears = Boolean(showAllYears);
  el.requestUpdate?.();
  if (!skipShow) showModal('client-detail-modal');
}
