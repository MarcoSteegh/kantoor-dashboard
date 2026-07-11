// @ts-nocheck
import { API_BASE, PLANNING_TYPE_CFG, PLANNING_STATUS_CFG } from './config.js';
import { escapeText, formatDateNL, getDueMeta, getSortedUsers } from './utils.js';
import { store } from './store.js';
import './components/clients-list.js';
import './components/client-detail.js';
import { showNotice, showModal, hideModal, askConfirm, apiCall } from './render.js';
import { required, maxLength, email, dateFormat, validate } from './validate.js';
import { apiRequest } from './api.js';

const MONTHS_NL = ['jan','feb','mrt','apr','mei','jun','jul','aug','sep','okt','nov','dec'];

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
        store.planningItems = (pd.data || []).map(planningCard);
    }, 'laden planning');
}

export function refreshPlanningViews() {
    if (store.currentViewId === 'planning') renderPlanningList();
    if (store.currentViewId === 'planning-year') {
        const v = document.getElementById('view-planning-year');
        const userId = v?.dataset.userId;
        const userName = v?.dataset.userName;
        if (userId) renderPlanningYearGrid(Number(userId), userName);
    }
    if (store.currentViewId === 'clients') renderClientsList();
    if (store.currentViewId === 'planning-overview') renderPlanningOverview();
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

function renderPlanningList() {
    const container = document.getElementById('planning-list');
    if (!container) return;
    const userId = Number(document.getElementById('planning-filter-user')?.value) || 0;
    const statusFilter = document.getElementById('planning-filter-status')?.value || '';
    const items = store.planningItems.filter(pi => {
        if (userId && pi.user_id !== userId) return false;
        if (statusFilter && pi.status !== statusFilter) return false;
        return true;
    });
    items.sort((a, b) => (a.deadline || '').localeCompare(b.deadline || ''));

    if (!items.length) {
        container.innerHTML = '<p class="empty-state">Geen planningitems gevonden.</p>';
        return;
    }

    const fragment = document.createDocumentFragment();
    items.forEach(pi => {
        const card = document.createElement('div');
        card.className = 'p-card';
        const due = getDueMeta(pi, new Date());
        const userName = pi.user_id ? (store.users.find(u => u.id === pi.user_id)?.name || 'Onbekend') : 'Nog niet toegewezen';
        card.innerHTML = `
            <div class="p-card-header">
                <span class="p-card-title">${escapeText(pi.client_name)}</span>
                <span class="p-card-type p-type-${escapeText(pi.type)}">${escapeText(pi.typeCode)}</span>
            </div>
            <div class="p-card-meta">${escapeText(pi.typeLabel)} · ${escapeText(formatDateNL(pi.deadline))} ${due.message ? '<span class="' + due.stateClass + '">' + escapeText(due.message) + '</span>' : ''}</div>
            <div class="p-card-meta">${planningStatusHTML(pi.status)} · ${escapeText(userName)}</div>
            <div class="p-card-actions">
                <button class="btn-sm" data-on="edit-planning" data-id="${pi.id}">Bewerken</button>
                <button class="btn-sm" data-on="delete-planning" data-id="${pi.id}">Verwijderen</button>
            </div>
        `;
        fragment.appendChild(card);
    });
    container.replaceChildren(fragment);
}

export function renderPlanningYearGrid(userId, userName) {
    const container = document.getElementById('planning-year-grid');
    if (!container) return;
    container.dataset.userId = userId;
    const h2 = document.getElementById('planning-year-title');
    if (h2) h2.textContent = `${escapeText(userName)} — ${store.planningYear}`;

    const userItems = store.planningItems.filter(pi => pi.user_id === userId);
    const clientIds = [...new Set(userItems.map(pi => pi.client_id))];
    const clients = store.planningClients.filter(c => clientIds.includes(c.id));
    clients.sort((a, b) => a.name.localeCompare(b.name, 'nl'));

    if (!clients.length) {
        container.innerHTML = '<p class="empty-state">Geen klanten met planning voor dit jaar.</p>';
        return;
    }

    let html = '<div class="p-grid-wrap"><table class="p-grid"><thead><tr><th class="p-grid-client">Klant</th>';
    for (let m = 0; m < 12; m++) {
        html += `<th>${MONTHS_NL[m]}</th>`;
    }
    html += '</tr></thead><tbody>';

    clients.forEach(c => {
        const clientItems = userItems.filter(pi => pi.client_id === c.id);
        const label = c.client_number ? `#${escapeText(c.client_number)} ${escapeText(c.name)}` : escapeText(c.name);
        html += `<tr><td class="p-grid-client"><a href="#" data-on="view-client" data-id="${c.id}">${label}</a></td>`;
        for (let m = 0; m < 12; m++) {
            const cellItems = clientItems.filter(pi => pi.month === m);
            if (!cellItems.length) {
                html += '<td class="p-grid-cell p-cell-empty"></td>';
            } else {
                const statuses = cellItems.map(pi => pi.status);
                const worst = statuses.includes('open') ? 'open' : statuses.includes('bezig') ? 'bezig' : 'gereed';
                html += `<td class="p-grid-cell p-cell-${worst}">`;
                cellItems.forEach(pi => {
                    html += `<span class="p-grid-tag p-tag-${pi.status}" title="${escapeText(pi.typeLabel)}" data-on="edit-planning" data-id="${pi.id}">${escapeText(pi.typeCode)}</span>`;
                });
                html += '</td>';
            }
        }
        html += '</tr>';
    });

    html += '</tbody></table></div>';
    container.innerHTML = html;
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

function renderPlanningOverview() {
    const container = document.getElementById('planning-overview-content');
    if (!container) return;

    const totals = {};
    store.planningItems.forEach(pi => {
        const key = `${pi.type}|${pi.status}`;
        if (!totals[key]) totals[key] = { type: pi.type, status: pi.status, count: 0, typeCode: pi.typeCode, statusLabel: pi.statusLabel };
        totals[key].count++;
    });

    const types = Object.values(totals);
    types.sort((a, b) => a.type.localeCompare(b.type) || a.status.localeCompare(b.status));

    if (!types.length) {
        container.innerHTML = '<p class="empty-state">Geen planningitems voor dit jaar.</p>';
        return;
    }

    let html = '<table class="audit-table"><thead><tr><th>Type</th><th>Status</th><th>Aantal</th></tr></thead><tbody>';
    types.forEach(t => {
        html += `<tr><td>${escapeText(t.typeCode)}</td><td>${planningStatusHTML(t.status)}</td><td>${t.count}</td></tr>`;
    });
    html += '</tbody></table>';
    container.innerHTML = html;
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
        planFilterUser.addEventListener('change', renderPlanningList);
    }
    const planFilterStatus = document.getElementById('planning-filter-status');
    if (planFilterStatus) {
        planFilterStatus.addEventListener('change', renderPlanningList);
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
