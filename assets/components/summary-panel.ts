import { LitElement, html } from 'lit';
import { getDueMeta, normalizeMeta } from '../utils.ts';
import type { Task } from '../store.ts';

export class KcSummaryPanel extends LitElement {
  static properties = {
    tasks: { type: Array },
  };

  declare tasks: Task[];

  createRenderRoot() { return this; }

  constructor() {
    super();
    this.tasks = [];
  }

  render() {
    try {
      const today = new Date();
      const active = this.tasks.filter((t: Task) => t.status !== 'Afgerond');
    let overdue = 0, overdueWeek = 0, dueSoon = 0, clientWait = 0;
    let totalProgress = 0;
    const userCounts: Record<string, number> = {};
    const typeCounts: Record<string, number> = {};

    active.forEach((t: Task) => {
      const due = getDueMeta(t, today);
      if (due.daysLeft != null) {
        if (due.daysLeft < 0) {
          overdue++;
          if (due.daysLeft < -7) overdueWeek++;
        } else if (due.daysLeft <= 3) {
          dueSoon++;
        }
      }
      if (t.status === 'Bij klant') clientWait++;
      const meta = normalizeMeta(t.meta);
      totalProgress += meta.progress;
      const u = t.user || 'Onbekend';
      userCounts[u] = (userCounts[u] || 0) + 1;
      let typeLabel = meta.dossierType;
      if (typeLabel === 'BTW') {
        const qMatch = t.title.toUpperCase().match(/\bQ([1-4])\b/);
        if (qMatch) typeLabel = `BTW Q${qMatch[1]}`;
      }
      typeCounts[typeLabel] = (typeCounts[typeLabel] || 0) + 1;
    });

    const avgProgress = active.length ? Math.round(totalProgress / active.length) : 0;

    const sortedUsers = Object.entries(userCounts).sort((a, b) => (b[1] as number) - (a[1] as number) || a[0].localeCompare(b[0], 'nl'));
    const sortedTypes = Object.entries(typeCounts).sort((a, b) => (b[1] as number) - (a[1] as number) || a[0].localeCompare(b[0], 'nl'));

    return html`
      <div class="summary-grid">
        <div class="metric"><span>Open dossiers</span><strong id="open-dossiers-count">${active.length}</strong></div>
        <div class="metric"><span>Te laat</span><strong id="overdue-count" style="color:var(--overdue)">${overdue}</strong></div>
        <div class="metric"><span>Te laat &gt; 7 dagen</span><strong id="overdue-week-count" style="color:var(--overdue)">${overdueWeek}</strong></div>
        <div class="metric"><span>Binnen 3 dagen</span><strong id="due-soon-count" style="color:var(--warning)">${dueSoon}</strong></div>
        <div class="metric"><span>Bij klant</span><strong id="client-wait-count">${clientWait}</strong></div>
        <div class="metric"><span>Gemiddelde voortgang</span><strong id="avg-progress-count">${avgProgress}%</strong></div>
      </div>
      <div class="split-grid">
        <div class="panel">
          <h3>Per medewerker</h3>
          <ul class="panel-list">
            ${sortedUsers.length ? sortedUsers.map(([label, count]) => html`
              <li><span>${label}</span><strong>${count}</strong></li>
            `) : html`<li><span>Geen gegevens</span><strong>0</strong></li>`}
          </ul>
        </div>
        <div class="panel">
          <h3>Per dossiertype</h3>
          <ul class="panel-list">
            ${sortedTypes.length ? sortedTypes.map(([label, count]) => html`
              <li><span>${label}</span><strong>${count}</strong></li>
            `) : html`<li><span>Geen gegevens</span><strong>0</strong></li>`}
          </ul>
        </div>
      </div>
    `;
    } catch (e) {
      console.error('[KcSummaryPanel] Render fout:', e);
      return html`<p style="color:var(--error);padding:16px">Fout bij laden overzicht.</p>`;
    }
  }
}

if (!customElements.get('kc-summary-panel')) {
  customElements.define('kc-summary-panel', KcSummaryPanel);
}
