// @ts-nocheck
import { API_BASE, PLANNING_TYPE_CFG, PLANNING_STATUS_CFG } from './config.ts';
import { escapeText, getSortedUsers } from './utils.js';
import { store } from './store.ts';
import './components/clients-list.js';
import './components/client-detail.js';
import './components/planning-list.js';
import './components/planning-year-grid.js';
import './components/planning-overview.js';
import { showNotice, showModal, hideModal, askConfirm, apiCall } from './render.js';
import { required, maxLength, email, dateFormat, validate } from './validate.js';
import { apiRequest } from './api.ts';

function getMonthFromDeadline(deadline) {
    if (!deadline) return -1;
    const m = deadline.split('-')[1];
    return m ? parseInt(m, 10) - 1 : -1;
}

export function planningStatusHTML(status) {
    const cfg = PLANNING_STATUS_CFG[status];
    if (!cfg) return escapeText(status);
    return `<span class="p-status-dot ${cfg.class}"></span> ${escapeText(cfg.label)}`;
}

import { html } from 'lit';
export function planningStatusLit(status) {
    const cfg = PLANNING_STATUS_CFG[status];
    if (!cfg) return html`${escapeText(status)}`;
    return html`<span class="p-status-dot ${cfg.class}"></span> ${escapeText(cfg.label)}`;
}

export function planningCard(pi) {
    const typeCfg = PLANNING_TYPE_CFG[pi.type] || { code: pi.type, label: pi.type };
    const statCfg = PLANNING_STATUS_CFG[pi.status] || { label: pi.status };
    const month = getMonthFromDeadline(pi.deadline);
    return { ...pi, typeCode: typeCfg.code, typeLabel: typeCfg.label, statusLabel: statCfg.label, month };
}

async function refreshPlanningData() {
    const year = store.planningYear;
    await apiCall(async () => {
        const cd = await apiRequest('GET', `${API_BASE}/api/clients.php`);
        store.planningClients = cd.data || [];
        const pd = await apiRequest('GET', `${API_BASE}/api/planning.php?action=list&year=${year}`);
        const raw = (pd.data || []).map(planningCard);
        store.planningItems = raw.filter((item, i, arr) => arr.findIndex(x => x.id === item.id) === i);
    }, 'laden planning');
}

export function refreshPlanningViews() {
    if (store.currentViewId === 'planning') {
        const container = document.getElementById('planning-list');
        if (container) {
            const userId = Number(document.getElementById('planning-filter-user')?.value) || 0;
            const statusFilter = document.getElementById('planning-filter-status')?.value || '';
            container.userId = userId;
            container.statusFilter = statusFilter;
            if (container.requestUpdate) container.requestUpdate();
        }
    }
    if (store.currentViewId === 'planning-year') {
        const v = document.getElementById('view-planning-year');
        const userId = v?.dataset.userId;
        const userName = v?.dataset.userName;
        if (userId) renderPlanningYearGrid(Number(userId), userName);
    }
    if (store.currentViewId === 'clients') renderClientsList();
    if (store.currentViewId === 'planning-overview') {
        const container = document.getElementById('planning-overview-content');
        if (container && container.requestUpdate) container.requestUpdate();
    }
}

export function buildPlanningTabs() {
    const container = document.getElementById('tabs-planning');
    if (!container) return;
    container.innerHTML = '';

    const sorted = getSortedUsers();
    const sep = document.createElement('span');
    sep.className = 'tab planning-sep';
    sep.textContent = '|';
    sep.style.cursor = 'default';
    sep.style.opacity = '0.3';
    container.appendChild(sep);

    const tabNames = {
        planning: 'Planning',
        clients: 'Klanten',
        'planning-overview': 'Overzicht'
    };

    Object.entries(tabNames).forEach(([key, label]) => {
        const t = document.createElement('div');
        t.className = 'tab planning-tab';
        t.dataset.on = 'tab';
        t.dataset.tab = key;
        t.textContent = label;
        container.appendChild(t);
    });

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
        t.dataset.userId = u.id;
        t.dataset.userName = u.name;
        t.textContent = u.name;
        container.appendChild(t);
    });
}

async function refreshPlanning() {
    await refreshPlanningData();
    buildPlanningTabs();
    refreshPlanningViews();
}

export function renderPlanningYearGrid(userId, userName) {
    const container = document.getElementById('planning-year-grid');
    if (!container) return;
    container.dataset.userId = userId;
    container.userId = userId;
    container.userName = userName || '';
    const title = document.getElementById('planning-year-title');
    if (title) title.textContent = `${userName || 'Naam'} — ${store.planningYear}`;
    if (container.requestUpdate) container.requestUpdate();
}

function renderBirthdayBanner() {
    const banner = document.getElementById('birthday-banner');
    if (!banner) return;
    const now = new Date();
    const todayStr = String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
    const sevenDays = [];
    for (let i = 0; i <= 7; i++) {
        const d = new Date(now);
        d.setDate(d.getDate() + i);
        sevenDays.push(String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'));
    }
    const upcomings = store.planningClients.filter(c => {
        if (!c.birthdate) return false;
        const mmdd = c.birthdate.slice(5);
        return sevenDays.includes(mmdd);
    });
    if (!upcomings.length) { banner.style.display = 'none'; banner.innerHTML = ''; return; }
    const todayMMDD = todayStr;
    const items = upcomings.map(c => {
        const mmdd = c.birthdate.slice(5);
        const isToday = mmdd === todayMMDD;
        const bd = new Date(c.birthdate);
        const nextBd = new Date(now.getFullYear(), bd.getMonth(), bd.getDate());
        if (nextBd < now) nextBd.setFullYear(nextBd.getFullYear() + 1);
        const age = nextBd.getFullYear() - bd.getFullYear();
        const label = isToday ? 'Vandaag jarig' : 'Jarig over ' + (sevenDays.indexOf(mmdd)) + ' dag' + (sevenDays.indexOf(mmdd) === 1 ? '' : 'en');
        return `<a href="#" data-on="view-client" data-id="${c.id}">${escapeText(c.name)}</a> ${label} (wordt ${age} jaar)`;
    });
    const hasToday = upcomings.some(c => c.birthdate.slice(5) === todayMMDD);
    banner.className = 'birthday-banner' + (hasToday ? ' today' : ' soon');
    banner.innerHTML = '🎂 ' + items.join('<br>🎂 ');
    banner.style.display = '';
}

function renderClientsList() {
    renderBirthdayBanner();
    const container = document.getElementById('clients-list');
    if (!container) return;
    const search = (document.getElementById('clients-search')?.value || '');
    container.clients = store.planningClients;
    container.search = search;
    if (container.requestUpdate) container.requestUpdate();
}

function openClientModal(clientId) {
    const client = clientId ? store.planningClients.find(c => c.id === clientId) : null;
    document.getElementById('client-modal-id').value = client ? client.id : '';
    document.getElementById('client-name').value = client ? client.name : '';
    document.getElementById('client-number').value = client ? (client.client_number || '') : '';

    document.getElementById('client-birthdate').value = client ? (client.birthdate || '') : '';
    document.getElementById('client-contact-name').value = '';
    document.getElementById('client-contact-email').value = '';
    document.getElementById('client-contact-role').value = '';
    document.getElementById('client-modal-title').textContent = client ? 'Klant bewerken' : 'Nieuwe klant';
    showModal('client-modal');
}

async function saveClient() {
    const id = document.getElementById('client-modal-id').value;
    const name = document.getElementById('client-name').value.trim();
    const clientNumber = document.getElementById('client-number').value.trim();
    const contactName = document.getElementById('client-contact-name').value.trim();
    const contactEmail = document.getElementById('client-contact-email').value.trim();
    const contactRole = document.getElementById('client-contact-role').value.trim();
    const birthdate = document.getElementById('client-birthdate').value || null;

    if (!validate(showNotice,
      () => required(name, 'Klantnaam'),
      () => maxLength(name, 200, 'Klantnaam'),
      () => maxLength(clientNumber, 20, 'Klantnummer'),
      () => email(contactEmail, 'Contactpersoon'),
      () => dateFormat(birthdate, 'Geboortedatum'),
    )) return;

    await apiCall(async () => {
        const body = { name, client_number: clientNumber || null, birthdate };
        if (id) {
            await apiRequest('PUT', `${API_BASE}/api/clients.php?id=${id}`, body);
        } else {
            if (contactName) {
                body.contacts = [{ name: contactName, email: contactEmail, role: contactRole }];
            }
            await apiRequest('POST', `${API_BASE}/api/clients.php`, body);
        }
        await refreshPlanning();
        hideModal('client-modal');
    }, 'opslaan klant', 'Klant opgeslagen.');
}

async function viewClient(clientId, skipShow) {
    const client = store.planningClients.find(c => c.id === clientId);
    if (!client) return;
    const yearSelector = document.getElementById('planning-year-select');
    const currentYear = yearSelector ? Number(yearSelector.value) : store.planningYear;
    const items = store.planningItems
        .filter(pi => pi.client_id === clientId && pi.year === currentYear)
        .sort((a, b) => (a.deadline || '').localeCompare(b.deadline || ''));

    const el = document.getElementById('client-detail-content');
    el.client = client;
    el.planningItems = items;
    el.planningYear = currentYear;
    if (el.requestUpdate) el.requestUpdate();
    if (!skipShow) showModal('client-detail-modal');
}

function openPlanningModal(planningId) {
    const item = planningId ? store.planningItems.find(pi => pi.id === planningId) : null;
    document.getElementById('planning-modal-id').value = item ? item.id : '';
    document.getElementById('planning-modal-title').textContent = item ? 'Planningitem bewerken' : 'Nieuw planningitem';

    const clientSel = document.getElementById('planning-client');
    if (!item) clientSel.innerHTML = '<option value="">Kies klant</option>';
    store.planningClients.forEach(c => {
        const opt = document.createElement('option');
        opt.value = c.id;
        opt.textContent = c.name;
        if (item && item.client_id === c.id) opt.selected = true;
        if (!item) clientSel.appendChild(opt);
    });
    if (item) {
        clientSel.value = item.client_id;
        clientSel.disabled = true;
    } else {
        clientSel.disabled = false;
    }

    document.getElementById('planning-type').value = item ? item.type : 'jaarrekening';
    document.getElementById('planning-year').value = item ? item.year : store.planningYear;
    document.getElementById('planning-deadline').value = item ? item.deadline : '';
    document.getElementById('planning-status').value = item ? item.status : 'open';
    document.getElementById('planning-notes').value = item ? (item.notes || '') : '';

    const userSel = document.getElementById('planning-user');
    userSel.innerHTML = '<option value="">Niet toegewezen</option>';
    getSortedUsers().forEach(u => {
        const opt = document.createElement('option');
        opt.value = u.id;
        opt.textContent = u.name;
        if (item && item.user_id === u.id) opt.selected = true;
        userSel.appendChild(opt);
    });

    showModal('planning-modal');
}

async function savePlanningItem() {
    const id = document.getElementById('planning-modal-id').value;
    const clientId = Number(document.getElementById('planning-client').value);
    const type = document.getElementById('planning-type').value;
    const year = Number(document.getElementById('planning-year').value);
    const deadline = document.getElementById('planning-deadline').value;
    const status = document.getElementById('planning-status').value;
    const userId = Number(document.getElementById('planning-user').value) || null;
    const notes = document.getElementById('planning-notes').value.trim();

    if (!validate(showNotice,
      () => required(clientId, 'Klant'),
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
        const detailModal = document.getElementById('client-detail-modal');
        if (detailModal.style.display === 'flex') {
            viewClient(Number(document.getElementById('planning-client').value), true);
        }
        hideModal('planning-modal');
    }, 'opslaan', 'Planningitem opgeslagen.');
}

function editPlanningItem(id) {
    openPlanningModal(id);
}

async function deletePlanningItem(id) {
    const ok = await askConfirm('Weet je zeker dat je dit planningitem wilt verwijderen?', { okText: 'Verwijderen' });
    if (!ok) return;
    await apiCall(async () => {
        await apiRequest('DELETE', `${API_BASE}/api/planning.php?id=${id}`);
        await refreshPlanning();
        const detailModal = document.getElementById('client-detail-modal');
        if (detailModal.style.display === 'flex') {
            const btn = detailModal.querySelector('[data-on="add-planning"]');
            if (btn) viewClient(Number(btn.dataset.client), true);
        }
    }, 'verwijderen', 'Planningitem verwijderd.');
}

export function initPlanning() {
    ['planning-year-select', 'planning-year-year', 'planning-year-ovw'].forEach(id => {
        const sel = document.getElementById(id);
        if (sel) {
            sel.addEventListener('change', () => {
                store.planningYear = Number(sel.value);
                refreshPlanning();
            });
        }
    });

    const clientSearch = document.getElementById('clients-search');
    if (clientSearch) {
        let timer;
        clientSearch.addEventListener('input', () => {
            clearTimeout(timer);
            timer = setTimeout(renderClientsList, 200);
        });
    }

    const planFilterUser = document.getElementById('planning-filter-user');
    if (planFilterUser) {
        planFilterUser.addEventListener('change', () => {
            const container = document.getElementById('planning-list');
            if (container) {
                container.userId = Number(planFilterUser.value) || 0;
                if (container.requestUpdate) container.requestUpdate();
            }
        });
    }
    const planFilterStatus = document.getElementById('planning-filter-status');
    if (planFilterStatus) {
        planFilterStatus.addEventListener('change', () => {
            const container = document.getElementById('planning-list');
            if (container) {
                container.statusFilter = planFilterStatus.value;
                if (container.requestUpdate) container.requestUpdate();
            }
        });
    }

    populatePlanningSelects();
}

function populatePlanningSelects() {
    const typeEl = document.getElementById('planning-type');
    if (typeEl) {
        typeEl.innerHTML = '';
        for (const [key, cfg] of Object.entries(PLANNING_TYPE_CFG)) {
            const opt = document.createElement('option');
            opt.value = key;
            opt.textContent = cfg.label;
            typeEl.appendChild(opt);
        }
    }
    const statusEl = document.getElementById('planning-status');
    if (statusEl) {
        statusEl.innerHTML = '';
        for (const [key, cfg] of Object.entries(PLANNING_STATUS_CFG)) {
            const opt = document.createElement('option');
            opt.value = key;
            opt.textContent = cfg.label;
            statusEl.appendChild(opt);
        }
    }
    const filterStatusEl = document.getElementById('planning-filter-status');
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
}

window.openClientModal = openClientModal;
window.saveClient = saveClient;
window.viewClient = viewClient;
window.openPlanningModal = openPlanningModal;
window.savePlanningItem = savePlanningItem;
window.editPlanningItem = editPlanningItem;
window.deletePlanningItem = deletePlanningItem;
