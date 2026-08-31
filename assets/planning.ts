import { API_BASE, PLANNING_TYPE_CFG, PLANNING_STATUS_CFG } from './config.ts';
import { escapeText, getSortedUsers, nextBirthday } from './utils.ts';
import { store, setPlanningClients, PlanningItem, Client } from './store.ts';
import { render } from 'lit';
import { getRecentIds, renderClientCard } from './components/clients-list.ts';
import './components/clients-list.ts';
import './components/client-detail.ts';
import './components/planning-list.ts';
import './components/planning-year-grid.ts';
import './components/planning-overview.ts';
import { showModal, hideModal, clearModalGuard } from './modal.ts';
import { askConfirm, resolveConfirm } from './confirm.ts';
import { showNotice, apiCall } from './render.ts';
import { required, maxLength, email, dateFormat, validate } from './validate.ts';
import { apiRequest } from './api.ts';
import { html } from 'lit';
import { byId } from './dom.ts';

const RECENT_CLIENTS_KEY = 'recentClientIds';
const RECENT_CLIENTS_MAX = 5;
let batchPreviewTimer: number | undefined;
let batchPreviewSeq = 0;

function trackRecentClient(clientId: number): void {
    const stored = JSON.parse(localStorage.getItem(RECENT_CLIENTS_KEY) || '[]') as number[];
    const filtered = stored.filter(id => id !== clientId);
    filtered.unshift(clientId);
    localStorage.setItem(RECENT_CLIENTS_KEY, JSON.stringify(filtered.slice(0, RECENT_CLIENTS_MAX)));
}

function getRecentClientIds(): number[] {
    return JSON.parse(localStorage.getItem(RECENT_CLIENTS_KEY) || '[]');
}

function getMonthFromDeadline(deadline: string | null | undefined): number {
    if (!deadline) return -1;
    const m = deadline.split('-')[1];
    return m ? parseInt(m, 10) - 1 : -1;
}

export function planningStatusHTML(status: string): string {
    const cfg = PLANNING_STATUS_CFG[status];
    if (!cfg) return escapeText(status);
    return `<span class="p-status-dot ${cfg.class}"></span> ${escapeText(cfg.label)}`;
}

export function planningStatusLit(status: string) {
    const cfg = PLANNING_STATUS_CFG[status];
    if (!cfg) return html`${escapeText(status)}`;
    return html`<span class="p-status-dot ${cfg.class}"></span> ${escapeText(cfg.label)}`;
}

export function planningCard(pi: PlanningItem) {
    const typeCfg = PLANNING_TYPE_CFG[pi.type] || { code: pi.type, label: pi.type };
    const statCfg = PLANNING_STATUS_CFG[pi.status] || { label: pi.status };
    const month = getMonthFromDeadline(pi.deadline);
    return { ...pi, typeCode: typeCfg.code, typeLabel: typeCfg.label, statusLabel: statCfg.label, month };
}

let planningLoadSeq = 0;

async function refreshPlanningData() {
    const year = store.planningYear;
    const seq = ++planningLoadSeq;
    await apiCall(async () => {
        const cd = await apiRequest<Client[]>('GET', `${API_BASE}/api/clients.php`);
        if (seq !== planningLoadSeq) return;
        setPlanningClients(cd.data || []);
        const pd = await apiRequest<PlanningItem[]>('GET', `${API_BASE}/api/planning.php?action=list&year=${year}`);
        if (seq !== planningLoadSeq) return;
        const raw = (pd.data || []).map(planningCard);
        store.planningItems = raw.filter((item, i, arr) => arr.findIndex(x => x.id === item.id) === i);
    }, 'laden planning');
}

export function refreshPlanningViews() {
    populatePlanningSelects();
    const getList = () => byId<HTMLKcPlanningListElement>('planning-list');
    const getYearView = () => byId<HTMLDivElement>('view-planning-year');
    const getOverview = () => byId<HTMLKcPlanningOverviewElement>('planning-overview-content');

    if (store.currentViewId === 'planning') {
        const container = getList();
        if (container) {
            container.userId = Number(byId<HTMLSelectElement>('planning-filter-user')?.value) || 0;
            container.statusFilter = byId<HTMLSelectElement>('planning-filter-status')?.value || '';
            container.requestUpdate?.();
        }
    }
    if (store.currentViewId === 'planning-year') {
        const v = getYearView();
        const userId = v?.dataset.userId;
        const userName = v?.dataset.userName;
        if (userId) renderPlanningYearGrid(Number(userId), userName);
    }
    if (store.currentViewId === 'clients') renderClientsList();
    if (store.currentViewId === 'planning-overview') {
        getOverview()?.requestUpdate?.();
    }
}

export function buildPlanningTabs() {
    const container = byId<HTMLDivElement>('tabs-planning');
    if (!container) return;
    container.innerHTML = '';

    const sorted = getSortedUsers();
    const sep = document.createElement('span');
    sep.className = 'tab planning-sep';
    sep.textContent = '|';
    sep.style.cursor = 'default';
    sep.style.opacity = '0.3';
    container.appendChild(sep);

    const tabNames: Record<string, string> = {
        planning: 'Planning',
        clients: 'Klanten',
        'planning-overview': 'Overzicht',
    };

    for (const [key, label] of Object.entries(tabNames)) {
        const t = document.createElement('div');
        t.className = 'tab planning-tab';
        t.dataset.on = 'tab';
        t.dataset.tab = key;
        t.textContent = label;
        container.appendChild(t);
    }

    const sep2 = document.createElement('span');
    sep2.className = 'tab planning-sep';
    sep2.textContent = '|';
    sep2.style.cursor = 'default';
    sep2.style.opacity = '0.3';
    container.appendChild(sep2);

    sorted.forEach(u => {
        const t = document.createElement('div');
        t.className = 'tab planning-tab';
        t.dataset.on = 'planning-user-tab';
        t.dataset.userId = String(u.id);
        t.dataset.userName = u.name;
        t.textContent = u.name;
        container.appendChild(t);
    });
}

async function refreshPlanning() {
    await refreshPlanningData();
    buildPlanningTabs();
    populatePlanningSelects();
    refreshPlanningViews();
}

export function renderPlanningYearGrid(userId: number, userName?: string) {
    const container = byId<HTMLKcPlanningYearGridElement>('planning-year-grid');
    if (!container) return;
    container.dataset.userId = String(userId);
    container.userId = userId;
    container.userName = userName || '';
    const title = byId<HTMLHeadingElement>('planning-year-title');
    if (title) title.textContent = `${userName || 'Naam'} — ${store.planningYear}`;
    container.requestUpdate?.();
}

function renderBirthdayBanner() {
    const banner = byId<HTMLDivElement>('birthday-banner');
    if (!banner) return;
    const now = new Date();
    const dayLabels: string[] = [];
    const dayKeys: string[] = [];
    for (let i = 0; i <= 7; i++) {
        const d = new Date(now);
        d.setDate(d.getDate() + i);
        dayKeys.push(String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'));
        if (i === 0) dayLabels.push('Vandaag');
        else if (i === 1) dayLabels.push('Morgen');
        else {
            const dagNamen = ['Zondag', 'Maandag', 'Dinsdag', 'Woensdag', 'Donderdag', 'Vrijdag', 'Zaterdag'];
            const maandNamen = ['jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
            dayLabels.push(dagNamen[d.getDay()] + ' ' + d.getDate() + ' ' + maandNamen[d.getMonth()]);
        }
    }
    const upcomings: Array<{ c: Client; nextBd: Date }> = [];
    for (const c of store.planningClients) {
        if (!c.birthdate) continue;
        const nextBd = nextBirthday(c.birthdate, now);
        const diff = new Date(nextBd.getFullYear(), nextBd.getMonth(), nextBd.getDate()).getTime() - new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
        const days = Math.round(diff / (1000 * 60 * 60 * 24));
        if (days >= 0 && days <= 7) upcomings.push({ c, nextBd });
    }
    if (!upcomings.length) { banner.style.display = 'none'; banner.innerHTML = ''; return; }

    const grouped: Record<string, Array<{ id: number; name: string; age: number }>> = {};
    for (const { c, nextBd } of upcomings) {
        const key = String(nextBd.getMonth() + 1).padStart(2, '0') + '-' + String(nextBd.getDate()).padStart(2, '0');
        const birthYear = new Date(c.birthdate!).getFullYear();
        const age = nextBd.getFullYear() - birthYear;
        const contactName = c.contacts?.length ? c.contacts[0].name : c.name;
        if (!grouped[key]) grouped[key] = [];
        grouped[key].push({ id: c.id, name: contactName, age });
    }
    for (const key of Object.keys(grouped)) {
        grouped[key].sort((a, b) => a.name.localeCompare(b.name, 'nl'));
    }

    const hasToday = dayKeys[0] in grouped;
    banner.className = 'birthday-banner' + (hasToday ? ' today' : ' soon');

    const activeDays: number[] = [];
    for (let i = 0; i < dayKeys.length; i++) {
        if (grouped[dayKeys[i]]) activeDays.push(i);
    }
    const maxCols = Math.max(...activeDays.map(i => grouped[dayKeys[i]].length));

    let html = '<table class="birthday-table"><tbody>';
    for (const i of activeDays) {
        const items = grouped[dayKeys[i]];
        html += `<tr><td class="birthday-day-label">🎂 ${dayLabels[i]}</td>`;
        for (let c = 0; c < maxCols; c++) {
            const item = items[c];
            html += `<td class="birthday-item">`;
            if (item) html += `<a href="#" data-on="view-client" data-id="${item.id}">${escapeText(item.name)}</a> – ${item.age} jaar`;
            html += '</td>';
        }
        html += '</tr>';
    }
    html += '</tbody></table>';
    banner.innerHTML = html;
    banner.style.display = '';
}

function renderClientsList() {
    renderBirthdayBanner();
    const container = byId<HTMLKcClientsListElement>('clients-list');
    if (!container) return;
    container.clients = store.planningClients;
    container.search = byId<HTMLInputElement>('clients-search')?.value || '';
    container.typeFilter = byId<HTMLSelectElement>('clients-type-filter')?.value || '';
    container.requestUpdate?.();

    const search = byId<HTMLInputElement>('clients-search')?.value || '';
    const typeFilter = byId<HTMLSelectElement>('clients-type-filter')?.value || '';
    const section = document.getElementById('clients-recent-section');
    const grid = document.getElementById('clients-recent-grid');
    if (!section || !grid) return;

    if (search || typeFilter) {
        section.style.display = 'none';
        return;
    }

    const recentIds = getRecentIds();
    const sorted = store.planningClients
        .filter((c: Client) => {
            if (typeFilter && c.type !== typeFilter) return false;
            return true;
        })
        .sort((a: Client, b: Client) => a.name.localeCompare(b.name, 'nl'));
    const recentClients = recentIds
        .map(id => sorted.find((c: Client) => c.id === id))
        .filter((c): c is Client => c !== undefined)
        .slice(0, 5);

    if (!recentClients.length) {
        section.style.display = 'none';
        return;
    }

    section.style.display = '';
    render(recentClients.map(c => renderClientCard(c)), grid);
}

function openClientModal(clientId?: number) {
    const client = clientId ? store.planningClients.find(c => c.id === clientId) : null;
    const idEl = byId<HTMLInputElement>('client-modal-id');
    if (idEl) idEl.value = client ? String(client.id) : '';
    const nameEl = byId<HTMLInputElement>('client-name');
    if (nameEl) nameEl.value = client ? client.name : '';
    const numEl = byId<HTMLInputElement>('client-number');
    if (numEl) numEl.value = client?.client_number || '';
    const lfEl = byId<HTMLSelectElement>('client-legal-form');
    if (lfEl) lfEl.value = client?.legal_form || '';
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

function showSimilarClientsWarning(similar: Array<{ id: number; name: string; similarity: number }>, newName: string): Promise<boolean> {
    const listEl = document.getElementById('similar-clients-list');
    if (listEl) {
        listEl.innerHTML = `<p>Er lijkt al een klant te bestaan met een vergelijkbare naam:</p><ul class="similar-clients-list">${similar.map(s => `<li><strong>${escapeText(s.name)}</strong> (${Math.round(s.similarity * 100)}% gelijk)</li>`).join('')}</ul><p>Weet je zeker dat je "${escapeText(newName)}" wilt toevoegen?</p>`;
    }
    showModal('similar-clients-modal');
    return new Promise<boolean>(resolve => {
        store.pendingSimilarResolve = resolve;
    });
}

const SIMILAR_ALLOW_KEY = 'similar-clients-always-allow';

function getSimilarAllowList(): string[] {
    try {
        const raw = localStorage.getItem(SIMILAR_ALLOW_KEY);
        const parsed = raw ? JSON.parse(raw) : [];
        return Array.isArray(parsed) ? parsed.map(n => String(n).toLowerCase()) : [];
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

async function saveClient() {
    const id = byId<HTMLInputElement>('client-modal-id')?.value || '';
    const name = byId<HTMLInputElement>('client-name')?.value.trim() || '';
    const clientNumber = byId<HTMLInputElement>('client-number')?.value.trim() || '';
    const legalForm = byId<HTMLSelectElement>('client-legal-form')?.value || '';
    const contactName = byId<HTMLInputElement>('client-contact-name')?.value.trim() || '';
    const contactEmail = byId<HTMLInputElement>('client-contact-email')?.value.trim() || '';
    const contactPhone = byId<HTMLInputElement>('client-contact-phone')?.value.trim() || '';
    const contactRole = byId<HTMLInputElement>('client-contact-role')?.value.trim() || '';
    const birthdate = byId<HTMLInputElement>('client-birthdate')?.value || null;

    if (!validate(showNotice,
      () => required(name, 'Klantnaam'),
      () => maxLength(name, 200, 'Klantnaam'),
      () => maxLength(clientNumber, 20, 'Klantnummer'),
      () => email(contactEmail, 'Contactpersoon'),
      () => dateFormat(birthdate || '', 'Geboortedatum'),
    )) return;

    await apiCall(async () => {
        const body: Record<string, unknown> = { name, client_number: clientNumber || null, birthdate, legal_form: legalForm || null };
        if (id) {
            if (contactName) {
                body.contacts = [{ name: contactName, email: contactEmail, phone: contactPhone, role: contactRole }];
            }
            await apiRequest('PUT', `${API_BASE}/api/clients.php?id=${id}`, body);
        } else {
            if (contactName) {
                body.contacts = [{ name: contactName, email: contactEmail, phone: contactPhone, role: contactRole }];
            }
            const alwaysAllow = getSimilarAllowList().includes(name.toLowerCase());
            const result = await apiRequest<{ similar_clients?: Array<{ id: number; name: string; similarity: number }> }>(
                'POST', `${API_BASE}/api/clients.php`, alwaysAllow ? { ...body, force: true } : body
            );
            if (result.ok && !alwaysAllow && result.data?.similar_clients?.length) {
                const confirmed = await showSimilarClientsWarning(result.data.similar_clients, name);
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
    }, 'opslaan klant', 'Klant opgeslagen.');
}

async function viewClient(clientId: number, skipShow?: boolean) {
    const client = store.planningClients.find(c => c.id === clientId);
    if (!client) return;
    trackRecentClient(clientId);
    const yearSelector = byId<HTMLSelectElement>('planning-year-select');
    const currentYear = yearSelector ? Number(yearSelector.value) : store.planningYear;
    const items = store.planningItems
        .filter(pi => pi.client_id === clientId && pi.year === currentYear)
        .sort((a, b) => (a.deadline || '').localeCompare(b.deadline || ''));

    const el = byId<HTMLKcClientDetailElement>('client-detail-content');
    if (!el) return;
    el.client = client;
    el.planningItems = items;
    el.planningYear = currentYear;
    el.requestUpdate?.();
    if (!skipShow) showModal('client-detail-modal');
}

function openPlanningModal(planningId?: number) {
    const item = planningId ? store.planningItems.find(pi => pi.id === planningId) : null;
    const idEl = byId<HTMLInputElement>('planning-modal-id');
    if (idEl) idEl.value = item ? String(item.id) : '';
    const titleEl = byId<HTMLHeadingElement>('planning-modal-title');
    if (titleEl) titleEl.textContent = item ? 'Planningitem bewerken' : 'Nieuw planningitem';

    const clientSel = byId<HTMLSelectElement>('planning-client');
    if (clientSel) {
        clientSel.innerHTML = item ? '' : '<option value="">Kies klant</option>';
        store.planningClients.forEach(c => {
            const opt = document.createElement('option');
            opt.value = String(c.id);
            opt.textContent = c.name;
            if (item && item.client_id === c.id) opt.selected = true;
            clientSel.appendChild(opt);
        });
        if (item) {
            clientSel.value = String(item.client_id);
            clientSel.disabled = true;
        } else {
            clientSel.disabled = false;
        }
    }

    const typeEl = byId<HTMLSelectElement>('planning-type');
    if (typeEl) typeEl.value = item ? item.type : 'jaarrekening';
    const yearEl = byId<HTMLSelectElement>('planning-year');
    if (yearEl) yearEl.value = item ? String(item.year) : String(store.planningYear);
    const dlEl = byId<HTMLInputElement>('planning-deadline');
    if (dlEl) {
        dlEl.value = item ? item.deadline : '';
        dlEl.onchange = () => {
            const yr = dlEl.value?.slice(0, 4);
            if (yr && yearEl) yearEl.value = yr;
        };
    }
    const statEl = byId<HTMLSelectElement>('planning-status');
    if (statEl) statEl.value = item ? item.status : 'open';
    const notesEl = byId<HTMLTextAreaElement>('planning-notes');
    if (notesEl) notesEl.value = item?.notes || '';

    const userSel = byId<HTMLSelectElement>('planning-user');
    if (userSel) {
        userSel.innerHTML = '<option value="">Niet toegewezen</option>';
        getSortedUsers().forEach(u => {
            const opt = document.createElement('option');
            opt.value = String(u.id);
            opt.textContent = u.name;
            if (item && item.user_id === u.id) opt.selected = true;
            userSel.appendChild(opt);
        });
    }

    showModal('planning-modal');
}

async function savePlanningItem() {
    const id = byId<HTMLInputElement>('planning-modal-id')?.value || '';
    const clientId = Number(byId<HTMLSelectElement>('planning-client')?.value) || 0;
    const type = byId<HTMLSelectElement>('planning-type')?.value || '';
    const year = Number(byId<HTMLSelectElement>('planning-year')?.value) || store.planningYear;
    const deadline = byId<HTMLInputElement>('planning-deadline')?.value || '';
    const status = byId<HTMLSelectElement>('planning-status')?.value || 'open';
    const userId = Number(byId<HTMLSelectElement>('planning-user')?.value) || null;
    const notes = byId<HTMLTextAreaElement>('planning-notes')?.value.trim() || '';

    if (!validate(showNotice,
      () => required(String(clientId || 0), 'Klant'),
      () => required(deadline, 'Deadline'),
    )) return;

    await apiCall(async () => {
        const body = { client_id: clientId, type, year, deadline, status, user_id: userId, notes };
        if (id) {
            await apiRequest('PUT', `${API_BASE}/api/planning.php?id=${id}`, body);
        } else {
            await apiRequest('POST', `${API_BASE}/api/planning.php`, body);
        }
        await refreshPlanning();
        const detailModal = byId<HTMLDivElement>('client-detail-modal');
        if (detailModal && detailModal.style.display === 'flex') {
            const pid = Number(byId<HTMLSelectElement>('planning-client')?.value);
            if (pid) viewClient(pid, true);
        }
        clearModalGuard('planning-modal');
        hideModal('planning-modal');
    }, 'opslaan', 'Planningitem opgeslagen.');
}

function editPlanningItem(id: number) {
    openPlanningModal(id);
}

async function deletePlanningItem(id: number) {
    const ok = await askConfirm('Weet je zeker dat je dit planningitem wilt verwijderen?', { okText: 'Verwijderen' });
    if (!ok) return;
    await apiCall(async () => {
        await apiRequest('DELETE', `${API_BASE}/api/planning.php?id=${id}`);
        await refreshPlanning();
        const detailModal = byId<HTMLDivElement>('client-detail-modal');
        if (detailModal && detailModal.style.display === 'flex') {
            const btn = detailModal.querySelector<HTMLButtonElement>('[data-on="add-planning"]');
            if (btn) viewClient(Number(btn.dataset.client), true);
        }
    }, 'verwijderen', 'Planningitem verwijderd.');
}

const BATCH_DEFAULT_TYPES: Record<string, string[]> = {
    person: ['ib'],
    organization: ['jaarrekening', 'deponering', 'ib', 'vpb', 'btw_q1', 'btw_q2', 'btw_q3', 'btw_q4'],
};

const BATCH_TYPE_DEFAULT_DEADLINE: Record<string, { month: number; day: number; nextYear?: boolean }> = {
    jaarrekening: { month: 5, day: 31 },
    deponering: { month: 12, day: 31 },
    ib: { month: 5, day: 1, nextYear: true },
    vpb: { month: 6, day: 1, nextYear: true },
    btw_q1: { month: 4, day: 30 },
    btw_q2: { month: 7, day: 31 },
    btw_q3: { month: 10, day: 31 },
    btw_q4: { month: 1, day: 31, nextYear: true },
};

function batchDeadlineFor(year: number, key: string): string {
    const d = BATCH_TYPE_DEFAULT_DEADLINE[key];
    if (!d) return '';
    const dlYear = d.nextYear ? year + 1 : year;
    const mm = String(d.month).padStart(2, '0');
    const dd = String(d.day).padStart(2, '0');
    return `${dlYear}-${mm}-${dd}`;
}

function renderBatchTypeRows() {
    const container = byId<HTMLDivElement>('planning-batch-types');
    if (!container) return;
    const clientTypeEl = byId<HTMLSelectElement>('planning-batch-client-type');
    const yearEl = byId<HTMLSelectElement>('planning-batch-year');
    const clientType = clientTypeEl?.value || '';
    const year = Number(yearEl?.value) || new Date().getFullYear();
    const defaults = BATCH_DEFAULT_TYPES[clientType] || Object.keys(PLANNING_TYPE_CFG);

    container.innerHTML = '';
    for (const [key, cfg] of Object.entries(PLANNING_TYPE_CFG)) {
        const row = document.createElement('div');
        row.className = 'batch-type-row';
        row.innerHTML = `
            <label class="batch-type-checkbox">
                <input type="checkbox" data-type-key="${key}" ${defaults.includes(key) ? 'checked' : ''}>
                <span>${escapeText(cfg.label)}</span>
            </label>
            <input type="date" data-type-deadline="${key}" value="${batchDeadlineFor(year, key)}" aria-label="Deadline ${escapeText(cfg.label)}">
        `;
        container.appendChild(row);
    }
    container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]').forEach(cb => cb.addEventListener('change', scheduleBatchPreview));
    container.querySelectorAll<HTMLInputElement>('input[type="date"]').forEach(dl => dl.addEventListener('change', scheduleBatchPreview));
}

export function openPlanningBatch() {
    const yearEl = byId<HTMLSelectElement>('planning-batch-year');
    if (yearEl && yearEl.options.length <= 1) {
        const currentYear = new Date().getFullYear();
        yearEl.innerHTML = '';
        for (let y = currentYear - 1; y <= currentYear + 3; y++) {
            const opt = document.createElement('option');
            opt.value = String(y);
            opt.textContent = String(y);
            if (y === currentYear) opt.selected = true;
            yearEl.appendChild(opt);
        }
    }

    const userEl = byId<HTMLSelectElement>('planning-batch-user');
    if (userEl) {
        userEl.innerHTML = '<option value="">Per klant (relation_manager)</option>';
        userEl.add(new Option('Niet toegewezen', 'none'));
        getSortedUsers().forEach(u => {
            const opt = document.createElement('option');
            opt.value = String(u.id);
            opt.textContent = u.name;
            userEl.appendChild(opt);
        });
    }

    const clientTypeEl = byId<HTMLSelectElement>('planning-batch-client-type');
    if (clientTypeEl) clientTypeEl.value = '';

    const resultEl = byId<HTMLDivElement>('planning-batch-result');
    if (resultEl) {
        resultEl.style.display = 'none';
        resultEl.textContent = '';
    }

    renderBatchTypeRows();
    scheduleBatchPreview();
    showModal('planning-batch-modal');
}

function batchAssignFromSelect(): { assign: 'client' | 'none' | 'all'; userId: number | null } {
    const userEl = byId<HTMLSelectElement>('planning-batch-user');
    const val = userEl?.value ?? '';
    if (val === 'none') return { assign: 'none', userId: null };
    if (val !== '') return { assign: 'all', userId: Number(val) };
    return { assign: 'client', userId: null };
}

async function refreshBatchPreview() {
    const seq = ++batchPreviewSeq;
    const year = Number(byId<HTMLSelectElement>('planning-batch-year')?.value) || new Date().getFullYear();
    const clientType = byId<HTMLSelectElement>('planning-batch-client-type')?.value || '';
    const { assign, userId } = batchAssignFromSelect();
    const checkboxes = [...document.querySelectorAll<HTMLInputElement>('#planning-batch-types input[type="checkbox"]')];
    const types = checkboxes.filter(cb => cb.checked).map(cb => cb.dataset.typeKey || '').filter(Boolean);
    if (!types.length) {
        renderBatchPreview(null);
        return;
    }
    const deadlines: Record<string, string> = {};
    for (const cb of checkboxes) {
        const key = cb.dataset.typeKey || '';
        if (!cb.checked || !key) continue;
        const dlInput = document.querySelector<HTMLInputElement>(`#planning-batch-types input[data-type-deadline="${key}"]`);
        if (dlInput?.value) deadlines[key] = dlInput.value;
    }
    try {
        const res = await apiRequest<{ clients: number; plannedClients: number; created: number; skipped: number; skippedNoForm: number; byType: Record<string, number>; byUser: Record<string, number> }>(
            'POST', `${API_BASE}/api/planning.php`,
            { action: 'batch_preview', year, client_type: clientType, assign, user_id: userId, types, deadlines }
        );
        if (seq !== batchPreviewSeq) return;
        renderBatchPreview(res.data || null);
    } catch {
        if (seq !== batchPreviewSeq) return;
        renderBatchPreview(null);
    }
}

function scheduleBatchPreview() {
    if (batchPreviewTimer) window.clearTimeout(batchPreviewTimer);
    batchPreviewTimer = window.setTimeout(() => void refreshBatchPreview(), 250);
}

function renderBatchPreview(data: { clients: number; plannedClients: number; created: number; skipped: number; skippedNoForm: number; byType: Record<string, number>; byUser: Record<string, number> } | null) {
    const el = byId<HTMLDivElement>('planning-batch-preview');
    if (!el) return;
    if (!data || data.created === 0) {
        el.style.display = 'none';
        el.textContent = '';
        return;
    }
    const typeParts = Object.entries(data.byType).map(([key, n]) => `${PLANNING_TYPE_CFG[key]?.label || key}: ${n}`);
    const userParts = Object.entries(data.byUser).map(([name, n]) => `${name}: ${n}`);
    el.innerHTML = `
        <div class="batch-preview-line"><strong>${data.created}</strong> items voor <strong>${data.plannedClients}</strong> klanten${data.skipped > 0 ? ` · <span class="batch-preview-skip">${data.skipped} bestaande overgeslagen</span>` : ''}${data.skippedNoForm > 0 ? ` · <span class="batch-preview-skip">${data.skippedNoForm} organisaties zonder rechtsvorm overgeslagen</span>` : ''}</div>
        <div class="batch-preview-line">Per type: ${escapeText(typeParts.join(' · '))}</div>
        <div class="batch-preview-line">Toewijzing: ${escapeText(userParts.join(' · '))}</div>
        <div class="batch-preview-note">Particulieren krijgen alleen IB; organisaties krijgen de types die bij hun rechtsvorm horen. Items krijgen de standaard-deadline per type als "uiterste datum"; stel de werkelijke datum per item in de planninglijst bij.</div>
    `;
    el.style.display = 'block';
}

export async function savePlanningBatch() {
    const year = Number(byId<HTMLSelectElement>('planning-batch-year')?.value) || new Date().getFullYear();
    const clientType = byId<HTMLSelectElement>('planning-batch-client-type')?.value || '';
    const { assign, userId } = batchAssignFromSelect();
    const checkboxes = [...document.querySelectorAll<HTMLInputElement>('#planning-batch-types input[type="checkbox"]')];
    const types = checkboxes.filter(cb => cb.checked).map(cb => cb.dataset.typeKey || '').filter(Boolean);
    if (!types.length) {
        showNotice('Selecteer minstens één type.', 'error');
        return;
    }

    const deadlines: Record<string, string> = {};
    for (const cb of checkboxes) {
        const key = cb.dataset.typeKey || '';
        if (!cb.checked || !key) continue;
        const dlInput = document.querySelector<HTMLInputElement>(`#planning-batch-types input[data-type-deadline="${key}"]`);
        if (dlInput?.value) deadlines[key] = dlInput.value;
    }

    await apiCall(async () => {
        const res = await apiRequest<{ created: number; skipped: number; skippedNoForm: number; clients: number; plannedClients: number; byUser: Record<string, number> }>('POST', `${API_BASE}/api/planning.php`, {
            action: 'batch_create',
            year,
            client_type: clientType,
            assign,
            user_id: userId,
            types,
            deadlines,
        });
        const resultEl = byId<HTMLDivElement>('planning-batch-result');
        if (resultEl && res.data) {
            resultEl.style.display = 'block';
            resultEl.textContent = `${res.data.created} items aangemaakt voor ${res.data.plannedClients} klanten` +
                (res.data.skipped > 0 ? ` · ${res.data.skipped} bestaande items overgeslagen` : '') +
                (res.data.skippedNoForm > 0 ? ` · ${res.data.skippedNoForm} organisaties zonder rechtsvorm overgeslagen` : '') + '.';
        }
        await refreshPlanning();
    }, 'genereren', undefined);
}

export function initPlanning() {
    const currentYear = new Date().getFullYear();
    (['planning-year-select', 'planning-year-year', 'planning-year-ovw', 'planning-year'] as const).forEach(id => {
        const sel = byId<HTMLSelectElement>(id);
        if (sel && !sel.dataset.filled) {
            sel.innerHTML = '';
            for (let y = currentYear - 1; y <= currentYear + 3; y++) {
                const opt = document.createElement('option');
                opt.value = String(y);
                opt.textContent = String(y);
                if (y === currentYear) opt.selected = true;
                sel.appendChild(opt);
            }
            sel.dataset.filled = '1';
        }
    });
    (['planning-year-select', 'planning-year-year', 'planning-year-ovw'] as const).forEach(id => {
        const sel = byId<HTMLSelectElement>(id);
        if (sel) {
            sel.addEventListener('change', () => {
                store.planningYear = Number(sel.value);
                refreshPlanning();
            });
        }
    });

    const clientSearch = byId<HTMLInputElement>('clients-search');
    if (clientSearch) {
        let timer: ReturnType<typeof setTimeout>;
        clientSearch.addEventListener('input', () => {
            clearTimeout(timer);
            timer = setTimeout(renderClientsList, 200);
        });
    }

    const clientsTypeFilter = byId<HTMLSelectElement>('clients-type-filter');
    if (clientsTypeFilter) {
        clientsTypeFilter.addEventListener('change', () => {
            const container = byId<HTMLKcClientsListElement>('clients-list');
            if (container) {
                container.typeFilter = clientsTypeFilter.value;
                container.requestUpdate?.();
            }
        });
    }

    const planFilterUser = byId<HTMLSelectElement>('planning-filter-user');
    if (planFilterUser) {
        planFilterUser.addEventListener('change', () => {
            const container = byId<HTMLKcPlanningListElement>('planning-list');
            if (container) {
                container.userId = Number(planFilterUser.value) || 0;
                container.requestUpdate?.();
            }
        });
    }
    const planFilterStatus = byId<HTMLSelectElement>('planning-filter-status');
    if (planFilterStatus) {
        planFilterStatus.addEventListener('change', () => {
            const container = byId<HTMLKcPlanningListElement>('planning-list');
            if (container) {
                container.statusFilter = planFilterStatus.value;
                container.requestUpdate?.();
            }
        });
    }

    const planFilterClient = byId<HTMLSelectElement>('planning-filter-client');
    if (planFilterClient) {
        planFilterClient.addEventListener('change', () => {
            const container = byId<HTMLKcPlanningListElement>('planning-list');
            if (container) {
                container.clientId = Number(planFilterClient.value) || 0;
                container.requestUpdate?.();
            }
        });
    }

    const planFilterClientType = byId<HTMLSelectElement>('planning-filter-client-type');
    if (planFilterClientType) {
        planFilterClientType.addEventListener('change', () => {
            // Een eerder gekozen klant kan niet meer binnen de nieuwe klantsoort vallen.
            // Reset beide waarden om een onterecht lege planninglijst te voorkomen.
            const clientFilter = byId<HTMLSelectElement>('planning-filter-client');
            if (clientFilter) clientFilter.value = '';
            populatePlanningClientFilter();
            const container = byId<HTMLKcPlanningListElement>('planning-list');
            if (container) {
                container.clientId = 0;
                container.clientType = planFilterClientType.value;
                container.requestUpdate?.();
            }
        });
    }

    const planSearch = byId<HTMLInputElement>('planning-search');
    if (planSearch) {
        let searchTimer: ReturnType<typeof setTimeout>;
        planSearch.addEventListener('input', () => {
            clearTimeout(searchTimer);
            searchTimer = setTimeout(() => {
                const container = byId<HTMLKcPlanningListElement>('planning-list');
                if (container) {
                    container.search = planSearch.value;
                    container.requestUpdate?.();
                }
            }, 200);
        });
    }

    const batchClientType = byId<HTMLSelectElement>('planning-batch-client-type');
    if (batchClientType) {
        batchClientType.addEventListener('change', () => {
            renderBatchTypeRows();
        });
    }

    const batchYear = byId<HTMLSelectElement>('planning-batch-year');
    if (batchYear) {
        batchYear.addEventListener('change', () => {
            renderBatchTypeRows();
        });
    }

    const batchUser = byId<HTMLSelectElement>('planning-batch-user');
    if (batchUser) {
        batchUser.addEventListener('change', scheduleBatchPreview);
    }

    populatePlanningSelects();
}

function populatePlanningSelects() {
    const typeEl = byId<HTMLSelectElement>('planning-type');
    if (typeEl) {
        typeEl.innerHTML = '';
        for (const [key, cfg] of Object.entries(PLANNING_TYPE_CFG)) {
            const opt = document.createElement('option');
            opt.value = key;
            opt.textContent = cfg.label;
            typeEl.appendChild(opt);
        }
    }
    const statusEl = byId<HTMLSelectElement>('planning-status');
    if (statusEl) {
        statusEl.innerHTML = '';
        for (const [key, cfg] of Object.entries(PLANNING_STATUS_CFG)) {
            const opt = document.createElement('option');
            opt.value = key;
            opt.textContent = cfg.label;
            statusEl.appendChild(opt);
        }
    }
    const filterStatusEl = byId<HTMLSelectElement>('planning-filter-status');
    if (filterStatusEl) {
        const currentVal = filterStatusEl.value;
        filterStatusEl.innerHTML = '<option value="">Alle statussen</option>';
        for (const [key, cfg] of Object.entries(PLANNING_STATUS_CFG)) {
            const opt = document.createElement('option');
            opt.value = key;
            opt.textContent = cfg.label;
            filterStatusEl.appendChild(opt);
        }
        filterStatusEl.value = currentVal || '';
    }

    const filterClientEl = byId<HTMLSelectElement>('planning-filter-client');
    if (filterClientEl) {
        populatePlanningClientFilter();
    }
}

function populatePlanningClientFilter() {
    const filterClientEl = byId<HTMLSelectElement>('planning-filter-client');
    const filterClientTypeEl = byId<HTMLSelectElement>('planning-filter-client-type');
    if (!filterClientEl) return;
    const currentVal = filterClientEl.value;
    const typeFilter = filterClientTypeEl?.value || '';
    filterClientEl.innerHTML = '<option value="">Alle klanten</option>';
    for (const client of store.planningClients) {
        if (client.relation_label && /employee|medewerker/i.test(client.relation_label)) continue;
        if (typeFilter && client.type !== typeFilter) continue;
        const opt = document.createElement('option');
        opt.value = String(client.id);
        opt.textContent = client.name;
        filterClientEl.appendChild(opt);
    }
    filterClientEl.value = currentVal || '';
}

declare global {
  interface Window {
    openClientModal: (id?: number) => void;
    saveClient: () => Promise<void>;
    viewClient: (id: number, skip?: boolean) => Promise<void>;
    openPlanningModal: (id?: number) => void;
    savePlanningItem: () => Promise<void>;
    editPlanningItem: (id: number) => void;
    deletePlanningItem: (id: number) => Promise<void>;
    openPlanningBatch: () => void;
    savePlanningBatch: () => Promise<void>;
  }
}

/* eslint-disable @typescript-eslint/no-empty-interface */
interface HTMLKcPlanningListElement extends HTMLElement { userId: number; statusFilter: string; clientId: number; clientType: string; search: string; requestUpdate?: () => void }
interface HTMLKcPlanningOverviewElement extends HTMLElement { requestUpdate?: () => void }
interface HTMLKcPlanningYearGridElement extends HTMLElement { userId: number; userName: string; requestUpdate?: () => void }
interface HTMLKcClientsListElement extends HTMLElement { clients: Client[]; search: string; typeFilter: string; requestUpdate?: () => void }
interface HTMLKcClientDetailElement extends HTMLElement { client: Client; planningItems: PlanningItem[]; planningYear: number; requestUpdate?: () => void }

window.openClientModal = openClientModal;
window.saveClient = saveClient;
window.viewClient = viewClient;
window.openPlanningModal = openPlanningModal;
window.savePlanningItem = savePlanningItem;
window.editPlanningItem = editPlanningItem;
window.deletePlanningItem = deletePlanningItem;
window.openPlanningBatch = openPlanningBatch;
window.savePlanningBatch = savePlanningBatch;
