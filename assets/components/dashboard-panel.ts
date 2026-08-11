import { LitElement, html } from 'lit';
import { store } from '../store.ts';
import type { Task, Client } from '../store.ts';
import { escapeText, formatDateNL } from '../utils.ts';

interface BirthdayGroup {
  date: Date;
  label: string;
  clients: Client[];
}

export class DashboardPanel extends LitElement {
  static properties = {
    tasksToday: { type: Array },
    tasksOverdue: { type: Array },
    birthdayGroups: { type: Array },
    planningSummary: { type: Array },
  };

  declare tasksToday: Task[];
  declare tasksOverdue: Task[];
  declare birthdayGroups: BirthdayGroup[];
  declare planningSummary: { label: string; count: number; cls: string }[];

  createRenderRoot() { return this; }

  constructor() {
    super();
    this.tasksToday = [];
    this.tasksOverdue = [];
    this.birthdayGroups = [];
    this.planningSummary = [];
  }

  connectedCallback() {
    super.connectedCallback();
    this.loadDashboardData();
  }

  loadDashboardData(): void {
    const userId = store.currentUser?.id;
    const today = new Date().toISOString().split('T')[0];

    this.tasksToday = store.tasks.filter((t: Task) =>
      t.userId === userId && t.status !== 'gereed' && t.deadline === today
    );
    this.tasksOverdue = store.tasks.filter((t: Task) =>
      t.userId === userId && t.status !== 'gereed' && t.deadline && t.deadline < today
    ).sort((a: Task, b: Task) => (a.deadline || '').localeCompare(b.deadline || ''));

    this.birthdayGroups = this.getBirthdaysThisWeek();

    const year = new Date().getFullYear();
    const items = store.planningItems.filter(p => p.year === year);
    const open = items.filter(p => p.status === 'open').length;
    const bezig = items.filter(p => p.status === 'bezig').length;
    const concept = items.filter(p => p.status === 'concept').length;
    const wacht = items.filter(p => p.status === 'wacht').length;
    const gereed = items.filter(p => p.status === 'gereed').length;
    this.planningSummary = [
      { label: 'Open', count: open, cls: 'open' },
      { label: 'Bezig', count: bezig, cls: 'bezig' },
      { label: 'Concept', count: concept, cls: 'concept' },
      { label: 'Wacht op klant', count: wacht, cls: 'wacht' },
      { label: 'Gereed', count: gereed, cls: 'gereed' },
      { label: 'Totaal', count: items.length, cls: '' },
    ];
    this.requestUpdate();
  }

  private getBirthdaysThisWeek(): BirthdayGroup[] {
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

  render() {
    try {
      const hasOverdue = this.tasksOverdue.length > 0;
      return html`
      <style>
        .dashboard-grid {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(340px, 1fr));
          gap: var(--space-xl);
          margin-top: var(--space-lg);
        }
        .dash-card {
          background: var(--panel);
          border: 1px solid var(--line);
          border-radius: var(--radius-lg);
          padding: var(--space-xl);
        }
        .dash-card h3 {
          margin: 0 0 var(--space-lg);
          font-size: var(--font-h3);
          display: flex;
          align-items: center;
          gap: var(--space-sm);
        }
        .dash-card h3 .badge {
          background: var(--accent);
          color: #fff;
          font-size: var(--font-sm);
          padding: 2px 8px;
          border-radius: var(--radius-full);
          font-weight: 600;
        }
        .dash-card h3 .badge.overdue { background: var(--overdue); }
        .task-row {
          display: flex;
          align-items: center;
          padding: var(--space-sm) 0;
          border-bottom: 1px solid var(--muted-panel);
          gap: var(--space-sm);
          font-size: var(--font-base);
        }
        .task-row:last-child { border-bottom: none; }
        .task-row .task-status {
          width: 8px; height: 8px; border-radius: 50%; flex-shrink: 0;
        }
        .task-row .task-status.open { background: var(--warning); }
        .task-row .task-status.bezig { background: var(--accent); }
        .task-row .task-title { flex: 1; }
        .task-row .task-deadline { color: var(--muted); font-size: var(--font-sm); white-space: nowrap; }
        .task-row .task-deadline.overdue { color: var(--overdue); font-weight: 600; }
        .empty-state { color: var(--muted); font-size: var(--font-base); padding: var(--space-md) 0; }
        .birthday-day { margin-bottom: var(--space-md); }
        .birthday-day-label { font-weight: 600; font-size: var(--font-sm); color: var(--muted); margin-bottom: var(--space-xs); text-transform: capitalize; }
        .birthday-name { padding: var(--space-xs) 0; font-size: var(--font-base); }
        .planning-stat { display: flex; align-items: center; justify-content: space-between; padding: var(--space-sm) 0; border-bottom: 1px solid var(--muted-panel); }
        .planning-stat:last-child { border-bottom: none; }
        .planning-stat-label { font-size: var(--font-base); }
        .planning-stat-count { font-weight: 700; font-size: var(--font-h3); }
        .planning-stat-count.open { color: var(--warning); }
        .planning-stat-count.bezig { color: var(--accent); }
        .planning-stat-count.concept { color: var(--concept); }
        .planning-stat-count.wacht { color: var(--wacht); }
        .planning-stat-count.gereed { color: var(--done); }
        .section-title { font-size: var(--font-h1); font-weight: 600; margin: 0; }
      </style>
      <h2 class="section-title">Dashboard</h2>
      <div class="dashboard-grid">
        <div class="dash-card">
          <h3>Mijn taken vandaag <span class="badge">${this.tasksToday.length}</span></h3>
          ${this.tasksToday.length === 0
            ? html`<div class="empty-state">Geen taken met deadline vandaag.</div>`
            : this.tasksToday.map((t: Task) => this.renderTask(t, false))}
        </div>
        <div class="dash-card">
          <h3>Verlopen deadlines ${hasOverdue ? html`<span class="badge overdue">${this.tasksOverdue.length}</span>` : ''}</h3>
          ${this.tasksOverdue.length === 0
            ? html`<div class="empty-state">Geen verlopen deadlines.</div>`
            : this.tasksOverdue.map((t: Task) => this.renderTask(t, true))}
        </div>
        <div class="dash-card">
          <h3>Verjaardagen deze week <span class="badge">${this.birthdayGroups.reduce((s: number, g: BirthdayGroup) => s + g.clients.length, 0)}</span></h3>
          ${this.birthdayGroups.length === 0
            ? html`<div class="empty-state">Geen verjaardagen deze week.</div>`
            : this.birthdayGroups.map((g: BirthdayGroup) => html`
              <div class="birthday-day">
                <div class="birthday-day-label">${escapeText(g.label)}</div>
                ${g.clients.map((c: Client) => html`<div class="birthday-name">🎂 ${escapeText(c.name)}</div>`)}
              </div>
            `)}
        </div>
        <div class="dash-card">
          <h3>Planning ${new Date().getFullYear()}</h3>
          ${this.planningSummary.map((s: { label: string; count: number; cls: string }) => html`
            <div class="planning-stat">
              <span class="planning-stat-label">${escapeText(s.label)}</span>
              <span class="planning-stat-count ${s.cls}">${s.count}</span>
            </div>
          `)}
        </div>
      </div>
    `;
    } catch (e) {
      console.error('[DashboardPanel] Render fout:', e);
      return html`<p style="color:var(--error);padding:16px">Fout bij laden dashboard.</p>`;
    }
  }

  private renderTask(t: Task, isOverdue: boolean) {
    const statusCls = t.status === 'bezig' ? 'bezig' : 'open';
    return html`
      <div class="task-row">
        <span class="task-status ${statusCls}"></span>
        <span class="task-title">${escapeText(t.title)}</span>
        <span class="task-deadline ${isOverdue ? 'overdue' : ''}">${t.deadline ? formatDateNL(t.deadline) : '—'}</span>
      </div>
    `;
  }
}

if (!customElements.get('kc-dashboard-panel')) {
  customElements.define('kc-dashboard-panel', DashboardPanel);
}

declare global {
  interface HTMLElementTagNameMap {
    'kc-dashboard-panel': DashboardPanel;
  }
}
