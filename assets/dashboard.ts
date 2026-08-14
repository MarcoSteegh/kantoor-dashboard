import { store } from './store.ts';
import type { Task, Client, PlanningItem } from './store.ts';
import { escapeText, formatDateNL } from './utils.ts';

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
      if (!c.birthdate) return false;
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

function renderTask(t: Task, isOverdue: boolean, daysUntil?: number): string {
  const statusCls = t.status === 'bezig' ? 'bezig' : 'open';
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

export function renderDashboard(): void {
  const container = document.getElementById('dashboard-panel');
  if (!container) return;

  const userId = store.currentUser?.id;
  const today = new Date().toISOString().split('T')[0];

  const tasksToday = store.tasks.filter((t: Task) =>
    t.userId === userId && t.status !== 'gereed' && t.deadline === today
  );
  const tasksOverdue = store.tasks.filter((t: Task) =>
    t.userId === userId && t.status !== 'gereed' && t.deadline && t.deadline < today
  ).sort((a: Task, b: Task) => (a.deadline || '').localeCompare(b.deadline || ''));

  const tasksUpcoming = store.tasks.filter((t: Task) => {
    if (t.userId !== userId || t.status === 'gereed' || !t.deadline) return false;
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

  html += `<div class="dash-card dash-card-link" data-on="dashboard-tasks">
    <h3>Mijn taken vandaag <span class="badge">${tasksToday.length}</span></h3>
    ${tasksToday.length === 0
      ? `<div class="empty-state">Geen taken met deadline vandaag.</div>`
      : tasksToday.map(t => renderTask(t, false)).join('')}
  </div>`;

  html += `<div class="dash-card dash-card-link" data-on="dashboard-tasks">
    <h3>Verlopen deadlines ${tasksOverdue.length > 0 ? `<span class="badge overdue">${tasksOverdue.length}</span>` : ''}</h3>
    ${tasksOverdue.length === 0
      ? `<div class="empty-state">Geen verlopen deadlines.</div>`
      : tasksOverdue.map(t => renderTask(t, true)).join('')}
  </div>`;

  html += `<div class="dash-card dash-card-link" data-on="dashboard-tasks">
    <h3>Komende deadlines (7 dagen) <span class="badge">${tasksUpcoming.length}</span></h3>
    ${tasksUpcoming.length === 0
      ? `<div class="empty-state">Geen deadlines in de komende 7 dagen.</div>`
      : tasksUpcoming.map(t => {
        const diff = Math.ceil((new Date(t.deadline!).getTime() - new Date(today).getTime()) / 86400000);
        return renderTask(t, false, diff);
      }).join('')}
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
