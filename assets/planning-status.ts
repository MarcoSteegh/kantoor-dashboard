/**
 * Statuslabels en de planningkaart als presentatiefragment (geen I/O).
 */
import { PLANNING_TYPE_CFG, PLANNING_STATUS_CFG } from './config.ts';
import { PlanningItem } from './store.ts';
import { escapeText } from './utils.ts';
import { html } from 'lit';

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
  return html`<span class="p-status-dot ${cfg.class}"></span>
    ${escapeText(cfg.label)}`;
}

export function planningCard(pi: PlanningItem) {
  const typeCfg = PLANNING_TYPE_CFG[pi.type] || {
    code: pi.type,
    label: pi.type,
  };
  const statCfg = PLANNING_STATUS_CFG[pi.status] || { label: pi.status };
  const month = getMonthFromDeadline(pi.deadline);
  return {
    ...pi,
    typeCode: typeCfg.code,
    typeLabel: typeCfg.label,
    statusLabel: statCfg.label,
    month,
  };
}
