import { store } from './store.ts';
import type { Task, Client, PlanningItem, NewsItem } from './store.ts';
import { escapeText, formatDateNL, localDateKey } from './utils.ts';
import { apiRequest } from './api.ts';
import { API_BASE, PLANNING_TYPE_CFG, DONE_STATUSES } from './config.ts';

interface BirthdayGroup {
  date: Date;
  label: string;
  clients: Client[];
}

function getBirthdaysThisWeek(): BirthdayGroup[] {
  const now = new Date();
  const dayOfWeek = now.getDay();
  const monday = new Date(now);
  monday.setDate(now.getDate() - ((dayOfWeek + 6) % 7));
  monday.setHours(0, 0, 0, 0);
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  sunday.setHours(23, 59, 59, 999);

  const dayNames = ['zondag', 'maandag', 'dinsdag', 'woensdag', 'donderdag', 'vrijdag', 'zaterdag'];
  const monthNames = ['', 'jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];

  const groups: BirthdayGroup[] = [];
  for (let d = new Date(monday); d <= sunday; d.setDate(d.getDate() + 1)) {
    const month = d.getMonth() + 1;
    const day = d.getDate();
    const mmdd = `${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const clients = store.planningClients.filter((c: Client) => {
      if (c.is_active === 0 || !c.birthdate) return false;
      return c.birthdate.substring(5) === mmdd;
    });
    if (clients.length > 0) {
      groups.push({
        date: new Date(d),
        label: `${dayNames[d.getDay()]} ${day} ${monthNames[month]}`,
        clients,
      });
    }
  }
  return groups;
}

function renderTask(t: Task, isOverdue: boolean, daysUntil?: number): string {  const statusCls = t.status === 'bezig' ? 'bezig' : 'open';
  const deadlineCls = isOverdue ? ' overdue' : '';
  let deadlineText = formatDateNL(t.deadline) === 'geen datum' ? '—' : formatDateNL(t.deadline);
  if (!isOverdue && daysUntil !== undefined) {
    if (daysUntil === 0) deadlineText += ' (vandaag)';
    else if (daysUntil === 1) deadlineText += ' (morgen)';
    else deadlineText += ` (over ${daysUntil} dagen)`;
  }
  return `<div class="task-row clickable" data-on="edit-task" data-id="${t.id}">
    <span class="task-status ${statusCls}"></span>
    <span class="task-title">${escapeText(t.title)}</span>
    <span class="task-deadline${deadlineCls}">${deadlineText}</span>
  </div>`;
}

/**
 * Nieuw-voor-jou ophalen (api/news.php). De server markeert het bezoek
 * tegelijk als gezien: wat is teruggegeven geldt als gezien.
 */
export async function fetchDashboardNews(): Promise<NewsItem[]> {
  const all: NewsItem[] = [];
  let offset = 0;
  // De server pagineert met NEWS_LIMIT en markeert pas na de laatste pagina
  // als gezien; haal daarom alle pagina's op voordat iets als gelezen geldt.
  for (let page = 0; page < 100; page++) {
    const res = await apiRequest<{ items?: NewsItem[]; has_more?: boolean }>(
      'GET',
      `${API_BASE}/api/news.php?offset=${offset}`,
    );
    const items = res.data?.items;
    const pageItems = Array.isArray(items) ? items : [];
    all.push(...pageItems);
    if (!res.data?.has_more || pageItems.length === 0) break;
    offset += pageItems.length;
  }
  return all;
}

/**
 * Nieuws verversen en het dashboard opnieuw tekenen bij wijziging. Stil bij
 * een fout: het nieuwsoverzicht mag het dashboard nooit breken. Vers nieuws
 * wordt samengevoegd met getoond nieuws (op soort+id, vers eerst), zodat
 * herhaald ophalen de kaart nooit wegtrekt voordat hij gelezen is; alleen
 * "Gezien" wist de weergave.
 */
export async function refreshDashboardNews(): Promise<void> {
  let fresh: NewsItem[];
  try {
    fresh = await fetchDashboardNews();
  } catch {
    return;
  }
  const keyOf = (entry: NewsItem): string => `${entry.kind}:${entry.id}`;
  const freshKeys = new Set(fresh.map(keyOf));
  const merged = [
    ...fresh,
    ...store.news.filter((entry) => !freshKeys.has(keyOf(entry))),
  ];
  const same =
    store.news.length === merged.length &&
    store.news.every(
      (entry, index) =>
        keyOf(entry) === keyOf(merged[index]) &&
        (entry.updated_at ?? null) === (merged[index]?.updated_at ?? null),
    );
  if (same) return;
  store.news = merged;
  renderDashboard();
}

/** Elke 30 seconden verversen zolang het dashboard zichtbaar is. */
const NEWS_POLL_MS = 30_000;
let newsPollTimer: ReturnType<typeof setInterval> | null = null;

export function startNewsPolling(): void {
  stopNewsPolling();
  newsPollTimer = setInterval(() => {
    if (store.currentMode !== 'dashboard') return;
    if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
    void refreshDashboardNews();
  }, NEWS_POLL_MS);
}

export function stopNewsPolling(): void {
  if (newsPollTimer !== null) {
    clearInterval(newsPollTimer);
    newsPollTimer = null;
  }
}

/** Verberg de nieuwskaart tot de volgende paginalading (server zag het al als gezien). */
export function dismissDashboardNews(): void {
  store.news = [];
  renderDashboard();
}

function renderNewsItem(item: NewsItem): string {
  if (item.kind === 'planning') {
    const label = PLANNING_TYPE_CFG[item.type ?? '']?.label ?? item.type ?? '';
    const title = `${label}${item.year ? ` ${item.year}` : ''}${item.client_name ? ` – ${escapeText(item.client_name)}` : ''}`;
    const deadline = item.deadline ? formatDateNL(item.deadline) : 'geen datum';
    return `<div class="task-row clickable" data-on="dashboard-planning">
      <span class="task-status open"></span>
      <span class="badge">Planning</span>
      <span class="task-title">${escapeText(title)}</span>
      <span class="task-deadline">${deadline === 'geen datum' ? '—' : deadline}</span>
    </div>`;
  }
  if (item.kind === 'rejected_task') {
    const deadline = item.deadline ? formatDateNL(item.deadline) : 'geen datum';
    const rejectedBy = item.rejected_by_name ? ` (geweigerd door ${escapeText(item.rejected_by_name)})` : '';
    return `<div class="task-row rejected-task" data-on="edit-task" data-id="${item.id}">
      <span class="task-status rejected"></span>
      <span class="badge rejected">Teruggegeven</span>
      <span class="task-title">${escapeText(item.title ?? '')}${rejectedBy}</span>
      <span class="task-deadline">${deadline === 'geen datum' ? '—' : deadline}</span>
      ${item.rejection_reason ? `<div class="rejection-reason">${escapeText(item.rejection_reason)}</div>` : ''}
    </div>`;
  }
  const deadline = item.deadline ? formatDateNL(item.deadline) : null;
  return `<div class="task-row clickable" data-on="edit-task" data-id="${item.id}">
    <span class="task-status open"></span>
    <span class="badge">Taak</span>
    <span class="task-title">${escapeText(item.title ?? '')}</span>
    <span class="task-deadline">${deadline ?? '—'}</span>
    <button type="button" class="btn-sm reject-btn" data-id="${item.id}" aria-label="Taak weigeren">Weigeren</button>
  </div>`;
}

/** Drempel voor de "Toon alles"-knop (gelijk aan de serverpaginering). */
const NEWS_TOGGLE_THRESHOLD = 20;
let newsExpanded = false;

/** Schakelt tussen de compacte, intern scrollbare lijst en volledige weergave. */
export function toggleNewsExpanded(): void {
  newsExpanded = !newsExpanded;
  renderDashboard();
}

export function renderDashboard(): void {
  const container = document.getElementById('dashboard-panel');
  if (!container) return;
  if (store.news.length === 0) newsExpanded = false;
  const userId = store.currentUser?.id;
  const today = localDateKey();

  const tasksToday = store.tasks.filter((t: Task) =>
    t.userId === userId && !t.rejectedAt && !DONE_STATUSES.has(t.status) && t.deadline === today
  );
  const tasksOverdue = store.tasks.filter((t: Task) =>
    t.userId === userId && !t.rejectedAt && !DONE_STATUSES.has(t.status) && t.deadline && t.deadline < today
  ).sort((a: Task, b: Task) => (a.deadline || '').localeCompare(b.deadline || ''));

  const tasksUpcoming = store.tasks.filter((t: Task) => {
    if (t.userId !== userId || t.rejectedAt || DONE_STATUSES.has(t.status) || !t.deadline) return false;
    if (t.deadline <= today) return false;
    const diff = Math.ceil((new Date(t.deadline).getTime() - new Date(today).getTime()) / 86400000);
    return diff <= 7;
  }).sort((a: Task, b: Task) => (a.deadline || '').localeCompare(b.deadline || ''));

  const birthdayGroups = getBirthdaysThisWeek();
  const totalBirthdays = birthdayGroups.reduce((s, g) => s + g.clients.length, 0);

  const year = new Date().getFullYear();
  const items = store.planningItems.filter((p: PlanningItem) => p.year === year);
  const open = items.filter(p => p.status === 'open').length;
  const bezig = items.filter(p => p.status === 'bezig').length;
  const concept = items.filter(p => p.status === 'concept').length;
  const wacht = items.filter(p => p.status === 'wacht').length;
  const gereed = items.filter(p => p.status === 'gereed').length;

  let html = `<h2 class="section-title">Dashboard</h2>
  <div class="dashboard-grid">`;
  if (store.news.length > 0) {
    html += `<div class="dash-card dash-card-news">
      <h3>Nieuw voor jou <span class="badge">${store.news.length}</span>
        <span class="news-card-actions">
          ${store.news.length > NEWS_TOGGLE_THRESHOLD
            ? `<button type="button" class="btn-sm" data-on="toggle-news" aria-expanded="${newsExpanded}">${newsExpanded ? 'Toon minder' : `Toon alles (${store.news.length})`}</button>`
            : ''}
          <button type="button" class="btn-sm" data-on="dismiss-news" aria-label="Markeren als gezien">Gezien</button>
        </span>
      </h3>
      <div class="news-list${newsExpanded ? ' news-list--expanded' : ''}">
        ${store.news.map((item) => renderNewsItem(item)).join('')}
      </div>
    </div>`;
  }

  html += `<div class="dash-card dash-card-link" data-on="dashboard-tasks">
    <h3>Mijn taken vandaag <span class="badge">${tasksToday.length}</span></h3>
    ${tasksToday.length === 0
      ? `<div class="empty-state">Geen taken met deadline vandaag.</div>`
      : tasksToday.map(t => renderTask(t, false)).join('')}
  </div>`;

  html += `<div class="dash-card dash-card-link" data-on="dashboard-tasks">
    <h3>Komende taken (7 dagen) <span class="badge">${tasksUpcoming.length}</span></h3>
    ${tasksUpcoming.length === 0
      ? `<div class="empty-state">Geen taken in de komende 7 dagen.</div>`
      : tasksUpcoming.map(t => {
        const diff = Math.ceil((new Date(t.deadline!).getTime() - new Date(today).getTime()) / 86400000);
        return renderTask(t, false, diff);
      }).join('')}
  </div>`;

  html += `<div class="dash-card dash-card-link" data-on="dashboard-tasks">
    <h3>Verlopen taken ${tasksOverdue.length > 0 ? `<span class="badge overdue">${tasksOverdue.length}</span>` : ''}</h3>
    ${tasksOverdue.length === 0
      ? `<div class="empty-state">Geen verlopen taken.</div>`
      : tasksOverdue.map(t => renderTask(t, true)).join('')}
  </div>`;

  html += `<div class="dash-card dash-card-link" data-on="dashboard-clients">
    <h3>Verjaardagen deze week <span class="badge">${totalBirthdays}</span></h3>
    ${birthdayGroups.length === 0
      ? `<div class="empty-state">Geen verjaardagen deze week.</div>`
      : birthdayGroups.map(g => `
        <div class="birthday-day">
          <div class="birthday-day-label">${escapeText(g.label)}</div>
          ${g.clients.map(c => `<div class="birthday-name">🎂 ${escapeText(c.name)}</div>`).join('')}
        </div>
      `).join('')}
  </div>`;

  html += `<div class="dash-card dash-card-link" data-on="dashboard-planning">
    <h3>Planning ${year}</h3>
    <div class="planning-stat"><span class="planning-stat-label">Open</span><span class="planning-stat-count open">${open}</span></div>
    <div class="planning-stat"><span class="planning-stat-label">Bezig</span><span class="planning-stat-count bezig">${bezig}</span></div>
    <div class="planning-stat"><span class="planning-stat-label">Concept</span><span class="planning-stat-count concept">${concept}</span></div>
    <div class="planning-stat"><span class="planning-stat-label">Wacht op klant</span><span class="planning-stat-count wacht">${wacht}</span></div>
    <div class="planning-stat"><span class="planning-stat-label">Gereed</span><span class="planning-stat-count gereed">${gereed}</span></div>
    <div class="planning-stat"><span class="planning-stat-label">Totaal</span><span class="planning-stat-count">${items.length}</span></div>
  </div>`;

  html += `</div>`;

  container.innerHTML = html;
}
