import type { TaskMeta } from './store.ts';

export const API_BASE: string = '/kantoor-dashboard';
export const debugMode: boolean = new URLSearchParams(window.location.search).has('debug');

export let STATUSES: string[] = [];
export let PRIORITIES: string[] = [];
export let dossierTypes: string[] = [];
export let planningTypes: string[] = [];
export let planningStatuses: string[] = [];
export let defaultMeta: TaskMeta = Object.freeze({ client: '', dossierNumber: '', dossierType: '', priority: '', progress: 0, note: '' });

interface TypeLabel { code: string; label: string }
interface StatusLabel { label: string; class: string }

export let PLANNING_TYPE_CFG: Record<string, TypeLabel> = {};
export let PLANNING_STATUS_CFG: Record<string, StatusLabel> = {};

interface AppConfig {
  ok: boolean;
  data?: {
    statuses: string[];
    priorities: string[];
    dossierTypes: string[];
    planningTypes: string[];
    planningStatuses: string[];
    planningTypeLabels: { key: string; code: string; label: string }[];
    planningStatusLabels: { key: string; label: string; class: string }[];
  };
  error?: string;
}

export const configReady: Promise<void> = (async () => {
  try {
    const res = await fetch(API_BASE + '/api/app-config.php');
    const json: AppConfig = await res.json();
    if (!json.ok) throw new Error(json.error || 'Config ophalen mislukt');
    const d = json.data!;
    STATUSES = d.statuses;
    PRIORITIES = d.priorities;
    dossierTypes = d.dossierTypes;
    planningTypes = d.planningTypes;
    planningStatuses = d.planningStatuses;
    PLANNING_TYPE_CFG = Object.fromEntries(d.planningTypeLabels.map(t => [t.key, { code: t.code, label: t.label }]));
    PLANNING_STATUS_CFG = Object.fromEntries(d.planningStatusLabels.map(s => [s.key, { label: s.label, class: s.class }]));
    defaultMeta = Object.freeze({ client: '', dossierNumber: '', dossierType: dossierTypes[0] || '', priority: PRIORITIES[1] || '', progress: 0, note: '' });
  } catch (e) {
    if (debugMode) console.error('Config load mislukt:', e);
  }
})();
