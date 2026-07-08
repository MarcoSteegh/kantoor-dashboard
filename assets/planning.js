import { API_BASE, debugMode, PLANNING_TYPE_CFG, PLANNING_STATUS_CFG } from './config.js';
import { escapeText, formatDateNL, getDueMeta, getSortedUsers } from './utils.js';
import { store } from './store.js';
import { showNotice, showModal, hideModal, askConfirm } from './render.js';
import { apiRequest } from './api.js';

const MONTHS_NL = ['jan','feb','mrt','apr','mei','jun','jul','aug','sep','okt','nov','dec'];

function getMonthFromDeadline(deadline) {
    if (!deadline) return -1;
    const m = deadline.split('-')[1];
    return m ? parseInt(m, 10) - 1 : -1;
}

function planningTypeLabel(type) {
    const cfg = PLANNING_TYPE_CFG[type];
    return cfg ? cfg.code : type;
}

function planningStatusHTML(status) {
    const cfg = PLANNING_STATUS_CFG[status];
    if (!cfg) return escapeText(status);
    return `<span class="p-status-dot ${cfg.class}"></span> ${escapeText(cfg.label)}`;
}

export function planningCard(pi) {
    const typeCfg = PLANNING_TYPE_CFG[pi.type] || { code: pi.type, label: pi.type };
    const statCfg = PLANNING_STATUS_CFG[pi.status] || { label: pi.status };
    const month = getMonthFromDeadline(pi.deadline);
    return { ...pi, typeCode: typeCfg.code, typeLabel: typeCfg.label, statusLabel: statCfg.label, month };
}

async function refreshPlanningData() {
    const year = store.planningYear;
    try {
        const cd = await apiRequest('GET', `${API_BASE}/api/clients.php`);
        store.planningClients = cd.data || [];

        const pd = await apiRequest('GET', `${API_BASE}/api/planning.php?action=list&year=${year}`);
        store.planningItems = (pd.data || []).map(planningCard);
    } catch (e) {
        showNotice('Fout bij laden planning: ' + e.message, 'error');
    }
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
    const search = (document.getElementById('clients-search')?.value || '').toLowerCase().trim();
    const filtered = search ? store.planningClients.filter(c => c.name.toLowerCase().includes(search) || (c.client_number || '').toLowerCase().includes(search)) : store.planningClients;
    filtered.sort((a, b) => a.name.localeCompare(b.name, 'nl'));

    if (!filtered.length) {
        container.innerHTML = '<p class="empty-state">Geen klanten gevonden.</p>';
        return;
    }

    const fragment = document.createDocumentFragment();
    filtered.forEach(c => {
        const card = document.createElement('div');
        card.className = 'p-client-card';
        const contacts = (c.contacts || []).map(ct => escapeText(ct.name)).join(', ');
        card.innerHTML = `
            <div class="p-client-card-header">
                <strong>${escapeText(c.name)}</strong>
                ${c.client_number ? `<span class="p-client-kvk">#${escapeText(c.client_number)}</span>` : ''}
            </div>
            ${contacts ? `<div class="p-client-contacts">${contacts}</div>` : ''}
            <div class="p-card-actions">
                <button class="btn-sm" data-on="view-client" data-id="${c.id}">Bekijken</button>
                <button class="btn-sm" data-on="edit-client" data-id="${c.id}">Bewerken</button>
            </div>
        `;
        fragment.appendChild(card);
    });
    container.replaceChildren(fragment);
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

    if (!name) { showNotice('Klantnaam is verplicht.', 'error'); return; }
    if (name.length > 200) { showNotice('Klantnaam mag maximaal 200 tekens bevatten.', 'error'); return; }
    if (clientNumber && clientNumber.length > 20) { showNotice('Klantnummer mag maximaal 20 tekens bevatten.', 'error'); return; }
    if (contactEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)) { showNotice('Ongeldig e-mailadres voor contactpersoon.', 'error'); return; }
    if (birthdate && !/^\d{4}-\d{2}-\d{2}$/.test(birthdate)) { showNotice('Ongeldige geboortedatum.', 'error'); return; }

    try {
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
        showNotice('Klant opgeslagen.', 'success');
    } catch (e) {
        showNotice('Fout bij opslaan klant: ' + e.message, 'error');
    }
}

async function viewClient(clientId, skipShow) {
    const client = store.planningClients.find(c => c.id === clientId);
    if (!client) return;
    const yearSelector = document.getElementById('planning-year-select');
    const currentYear = yearSelector ? Number(yearSelector.value) : store.planningYear;
    const items = store.planningItems.filter(pi => pi.client_id === clientId && pi.year === currentYear);
    items.sort((a, b) => (a.deadline || '').localeCompare(b.deadline || ''));

    const contacts = (client.contacts || []).map(ct => escapeText(ct.name) + (ct.email ? ' (' + escapeText(ct.email) + ')' : '')).join(', ');

    let birthdayHtml = '';
    if (client.birthdate) {
        const today = new Date();
        const bd = new Date(client.birthdate);
        const nextBd = new Date(today.getFullYear(), bd.getMonth(), bd.getDate());
        if (nextBd < today) nextBd.setFullYear(nextBd.getFullYear() + 1);
        const diffDays = Math.ceil((nextBd - today) / (1000 * 60 * 60 * 24));
        const age = nextBd.getFullYear() - bd.getFullYear();
        if (diffDays === 0) {
            birthdayHtml = `<p class="p-birthday today">🎂 Vandaag jarig! (wordt ${age} jaar)</p>`;
        } else if (diffDays <= 14) {
            birthdayHtml = `<p class="p-birthday soon">🎂 Jarig over ${diffDays} dag${diffDays === 1 ? '' : 'en'} (wordt ${age} jaar)</p>`;
        }
    }

    let html = `<div class="p-client-detail">
        <h3>${escapeText(client.name)}</h3>
        ${client.client_number ? `<p class="p-client-kvk">Klantnummer: #${escapeText(client.client_number)}</p>` : ''}

        ${contacts ? `<p class="p-client-contacts">${contacts}</p>` : ''}
        ${birthdayHtml}
        <div style="margin:var(--space-lg) 0">
            <button class="btn-sm" data-on="add-planning" data-client="${client.id}">+ Planningitem</button>
            <button class="btn-sm" data-on="edit-client" data-id="${client.id}">Bewerken</button>
        </div>
        <table class="audit-table"><thead><tr><th>Type</th><th>Deadline</th><th>Medewerker</th><th>Status</th><th></th></tr></thead><tbody>`;

    items.forEach(pi => {
        const user = store.users.find(u => u.id === pi.user_id);
        html += `<tr>
            <td><span class="p-type-${escapeText(pi.type)}">${escapeText(pi.typeCode)}</span> ${escapeText(pi.typeLabel)}</td>
            <td>${escapeText(formatDateNL(pi.deadline))}</td>
            <td>${user ? escapeText(user.name) : '-'}</td>
            <td>${planningStatusHTML(pi.status)}</td>
            <td><button class="btn-sm" data-on="edit-planning" data-id="${pi.id}">Bewerken</button></td>
        </tr>`;
    });

    html += '</tbody></table></div>';
    if (!items.length) html += '<p class="empty-state">Geen planningitems voor dit jaar.</p>';
    html += '</div>';

    document.getElementById('client-detail-content').innerHTML = html;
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

    if (!clientId || !deadline) {
        showNotice('Klant en deadline zijn verplicht.', 'error');
        return;
    }

    try {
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
        showNotice('Planningitem opgeslagen.', 'success');
    } catch (e) {
        showNotice('Fout bij opslaan: ' + e.message, 'error');
    }
}

function editPlanningItem(id) {
    openPlanningModal(id);
}

async function deletePlanningItem(id) {
    const ok = await askConfirm('Weet je zeker dat je dit planningitem wilt verwijderen?', { okText: 'Verwijderen' });
    if (!ok) return;
    try {
        await apiRequest('DELETE', `${API_BASE}/api/planning.php?id=${id}`);
        await refreshPlanning();
        const detailModal = document.getElementById('client-detail-modal');
        if (detailModal.style.display === 'flex') {
            const btn = detailModal.querySelector('[data-on="add-planning"]');
            if (btn) viewClient(Number(btn.dataset.client), true);
        }
        showNotice('Planningitem verwijderd.', 'success');
    } catch (e) {
        showNotice('Fout bij verwijderen: ' + e.message, 'error');
    }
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
