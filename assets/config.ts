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

/** Alle statuswaarden die "afgerond" betekenen (dashboard, kanban, e-mail). */
export const DONE_STATUSES: ReadonlySet<string> = new Set(['Afgerond', 'gereed']);

export const LEGAL_FORM_LABELS: Record<string, string> = {
  bv: 'B.V.',
  nv: 'N.V.',
  vof: 'V.O.F.',
  cv: 'C.V.',
  maatschap: 'Maatschap',
  eenmanszaak: 'Eenmanszaak',
  stichting: 'Stichting',
  vereniging: 'Vereniging',
  cooperatie: 'Coöperatie',
};

export function legalFormLabel(form: string | null | undefined): string {
  if (!form) return '';
  return LEGAL_FORM_LABELS[form.toLowerCase()] || form;
}

export let PLANNING_TYPE_CFG: Record<string, TypeLabel> = {};
export let PLANNING_STATUS_CFG: Record<string, StatusLabel> = {};
export let APP_VERSION = '';
export let CREDENTIAL_ROTATION_MONTHS = 6;

interface AppConfig {
  ok: boolean;
  data?: {
    version?: string;
    statuses: string[];
    priorities: string[];
    dossierTypes: string[];
    planningTypes: string[];
    planningStatuses: string[];
    planningTypeLabels: { key: string; code: string; label: string }[];
    planningStatusLabels: { key: string; label: string; class: string }[];
    credentialRotationMonths?: number;
  };
  error?: string;
}

export const configReady: Promise<void> = (async () => {
  try {
    const res = await fetch(API_BASE + '/api/app-config.php');
    const json: AppConfig = await res.json();
    if (!json.ok) throw new Error(json.error || 'Config ophalen mislukt');
    const d = json.data!;
    APP_VERSION = d.version || '';
    STATUSES = d.statuses;
    PRIORITIES = d.priorities;
    dossierTypes = d.dossierTypes;
    planningTypes = d.planningTypes;
    planningStatuses = d.planningStatuses;
    PLANNING_TYPE_CFG = Object.fromEntries(d.planningTypeLabels.map(t => [t.key, { code: t.code, label: t.label }]));
    PLANNING_STATUS_CFG = Object.fromEntries(d.planningStatusLabels.map(s => [s.key, { label: s.label, class: s.class }]));
    if (typeof d.credentialRotationMonths === 'number' && d.credentialRotationMonths > 0) {
      CREDENTIAL_ROTATION_MONTHS = d.credentialRotationMonths;
    }
    defaultMeta = Object.freeze({ client: '', dossierNumber: '', dossierType: dossierTypes[0] || '', priority: PRIORITIES[1] || '', progress: 0, note: '' });
  } catch (e) {
    console.error('Config load mislukt:', e);
    const msg = e instanceof Error ? e.message : String(e);
    const el = document.getElementById('loading');
    if (el) {
      el.innerHTML = `<div style="padding:24px;text-align:center;color:#dc3545">
        <h2>Kon configuratie niet laden</h2>
        <p style="color:#6c757d;margin-top:8px">${msg}</p>
        <p style="color:#6c757d;margin-top:16px">Ververs de pagina of neem contact op met de beheerder.</p>
      </div>`;
    }
  }
})();
