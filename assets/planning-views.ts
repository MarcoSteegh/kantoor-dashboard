/**
 * Orchestrator: dataload, tabs, filters, jaargrid en de cliëntentabel
 * met verjaardagsbanner. De domeinmodules importeren hier `refreshPlanning`.
 */
import type { HTMLKcClientsListElement, HTMLKcPlanningListElement, HTMLKcPlanningOverviewElement, HTMLKcPlanningYearGridElement } from './planning-elements.ts';
import { API_BASE, PLANNING_TYPE_CFG, PLANNING_STATUS_CFG } from './config.ts';
import { apiCall } from './render.ts';
import { apiRequest } from './api.ts';
import { byId } from './dom.ts';
import { escapeText, getSortedUsers, nextBirthday } from './utils.ts';
import { getRecentIds, renderClientCard } from './components/clients-list.ts';
import { planningCard } from './planning-status.ts';
import { render } from 'lit';
import { store, setPlanningClients, isClientActive, PlanningItem, Client } from './store.ts';

let planningLoadSeq = 0;

async function refreshPlanningData() {
  const year = store.planningYear;
  const seq = ++planningLoadSeq;
  await apiCall(async () => {
    const cd = await apiRequest<Client[]>('GET', `${API_BASE}/api/clients.php`);
    if (seq !== planningLoadSeq) return;
    setPlanningClients(cd.data || []);
    const pd = await apiRequest<PlanningItem[]>(
      'GET',
      `${API_BASE}/api/planning.php?action=list&year=${year}`,
    );
    if (seq !== planningLoadSeq) return;
    const raw = (pd.data || []).map(planningCard);
    store.planningItems = raw.filter(
      (item, i, arr) => arr.findIndex((x) => x.id === item.id) === i,
    );
  }, 'laden planning');
}

export function refreshPlanningViews() {
  populatePlanningSelects();
  const getList = () => byId<HTMLKcPlanningListElement>('planning-list');
  const getYearView = () => byId<HTMLDivElement>('view-planning-year');
  const getOverview = () =>
    byId<HTMLKcPlanningOverviewElement>('planning-overview-content');

  if (store.currentViewId === 'planning') {
    const container = getList();
    if (container) {
      container.userId =
        Number(byId<HTMLSelectElement>('planning-filter-user')?.value) || 0;
      container.statusFilter =
        byId<HTMLSelectElement>('planning-filter-status')?.value || '';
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
  const overview = getOverview();
  if (overview) {
    overview.year = Number(byId<HTMLSelectElement>('planning-year-ovw')?.value) || store.planningYear;
    overview.requestUpdate?.();
  }
}

export function buildPlanningTabs() {
  const container = byId<HTMLDivElement>('tabs-planning');
  if (!container) return;
  container.innerHTML = '';
  container.setAttribute('role', 'tablist');
  container.setAttribute('aria-label', 'Planning navigatie');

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
    const t = document.createElement('button');
    t.className = 'tab planning-tab';
    t.setAttribute('role', 'tab');
    t.setAttribute('aria-selected', 'false');
    t.setAttribute('tabindex', '-1');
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

  sorted.forEach((u) => {
    const t = document.createElement('div');
    t.className = 'tab planning-tab';
    t.dataset.on = 'planning-user-tab';
    t.dataset.userId = String(u.id);
    t.dataset.userName = u.name;
    t.textContent = u.name;
    container.appendChild(t);
  });
}

export async function refreshPlanning() {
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
  if (title)
    title.textContent = `${userName || 'Naam'} — ${store.planningYear}`;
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
    dayKeys.push(
      String(d.getMonth() + 1).padStart(2, '0') +
        '-' +
        String(d.getDate()).padStart(2, '0'),
    );
    if (i === 0) dayLabels.push('Vandaag');
    else if (i === 1) dayLabels.push('Morgen');
    else {
      const dagNamen = [
        'Zondag',
        'Maandag',
        'Dinsdag',
        'Woensdag',
        'Donderdag',
        'Vrijdag',
        'Zaterdag',
      ];
      const maandNamen = [
        'jan',
        'feb',
        'mrt',
        'apr',
        'mei',
        'jun',
        'jul',
        'aug',
        'sep',
        'okt',
        'nov',
        'dec',
      ];
      dayLabels.push(
        dagNamen[d.getDay()] +
          ' ' +
          d.getDate() +
          ' ' +
          maandNamen[d.getMonth()],
      );
    }
  }
  const upcomings: Array<{ c: Client; nextBd: Date }> = [];
  for (const c of store.planningClients) {
    if (!isClientActive(c) || !c.birthdate) continue;
    const nextBd = nextBirthday(c.birthdate, now);
    const diff =
      new Date(
        nextBd.getFullYear(),
        nextBd.getMonth(),
        nextBd.getDate(),
      ).getTime() -
      new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const days = Math.round(diff / (1000 * 60 * 60 * 24));
    if (days >= 0 && days <= 7) upcomings.push({ c, nextBd });
  }
  if (!upcomings.length) {
    banner.style.display = 'none';
    banner.innerHTML = '';
    return;
  }

  const grouped: Record<
    string,
    Array<{ id: number; name: string; age: number }>
  > = {};
  for (const { c, nextBd } of upcomings) {
    const key =
      String(nextBd.getMonth() + 1).padStart(2, '0') +
      '-' +
      String(nextBd.getDate()).padStart(2, '0');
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
  const maxCols = Math.max(
    ...activeDays.map((i) => grouped[dayKeys[i]].length),
  );

  let html = '<table class="birthday-table"><tbody>';
  for (const i of activeDays) {
    const items = grouped[dayKeys[i]];
    html += `<tr><td class="birthday-day-label">🎂 ${dayLabels[i]}</td>`;
    for (let c = 0; c < maxCols; c++) {
      const item = items[c];
      html += `<td class="birthday-item">`;
      if (item)
        html += `<a href="#" data-on="view-client" data-id="${item.id}">${escapeText(item.name)}</a> – ${item.age} jaar`;
      html += '</td>';
    }
    html += '</tr>';
  }
  html += '</tbody></table>';
  banner.innerHTML = html;
  banner.style.display = '';
}

export function renderClientsList() {
  renderBirthdayBanner();
  const container = byId<HTMLKcClientsListElement>('clients-list');
  if (!container) return;
  container.clients = store.planningClients.filter(isClientActive);
  container.search = byId<HTMLInputElement>('clients-search')?.value || '';
  container.typeFilter =
    byId<HTMLSelectElement>('clients-type-filter')?.value || '';
  const sortEl = byId<HTMLSelectElement>('clients-sort');
  if (sortEl) container.sort = (sortEl.value as 'name' | 'number' | 'recent') || 'name';
  container.requestUpdate?.();

  const search = byId<HTMLInputElement>('clients-search')?.value || '';
  const typeFilter =
    byId<HTMLSelectElement>('clients-type-filter')?.value || '';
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
      if (!isClientActive(c)) return false;
      if (typeFilter && c.type !== typeFilter) return false;
      return true;
    })
    .sort((a: Client, b: Client) => a.name.localeCompare(b.name, 'nl'));
  const recentClients = recentIds
    .map((id) => sorted.find((c: Client) => c.id === id))
    .filter((c): c is Client => c !== undefined)
    .slice(0, 5);

  if (!recentClients.length) {
    section.style.display = 'none';
    return;
  }

  section.style.display = '';
  render(
    recentClients.map((c) => renderClientCard(c)),
    grid,
  );
}

export function populatePlanningSelects() {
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

export function populatePlanningClientFilter() {
  const filterClientEl = byId<HTMLSelectElement>('planning-filter-client');
  const filterClientTypeEl = byId<HTMLSelectElement>(
    'planning-filter-client-type',
  );
  if (!filterClientEl) return;
  const currentVal = filterClientEl.value;
  const typeFilter = filterClientTypeEl?.value || '';
  filterClientEl.innerHTML = '<option value="">Alle klanten</option>';
  for (const client of store.planningClients) {
    if (!isClientActive(client)) continue;
    if (
      client.relation_label &&
      /employee|medewerker/i.test(client.relation_label)
    )
      continue;
    if (typeFilter && client.type !== typeFilter) continue;
    const opt = document.createElement('option');
    opt.value = String(client.id);
    opt.textContent = client.name;
    filterClientEl.appendChild(opt);
  }
  filterClientEl.value = currentVal || '';
}
