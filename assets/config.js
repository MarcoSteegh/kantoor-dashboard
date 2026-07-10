/** @type {string} */
export const API_BASE = '/kantoor-dashboard';
/** @type {boolean} */
export const debugMode = new URLSearchParams(window.location.search).has('debug');

/** @type {string[]} */
export let STATUSES = [];
/** @type {string[]} */
export let PRIORITIES = [];
/** @type {string[]} */
export let dossierTypes = [];
/** @type {string[]} */
export let planningTypes = [];
/** @type {string[]} */
export let planningStatuses = [];
/** @type {import('./store.js').TaskMeta} */
export let defaultMeta = Object.freeze({ client: '', dossierNumber: '', dossierType: '', priority: '', progress: 0, note: '' });
/** @type {Object<string, {code: string, label: string}>} */
export let PLANNING_TYPE_CFG = {};
/** @type {Object<string, {label: string, class: string}>} */
export let PLANNING_STATUS_CFG = {};

/** @type {Promise<void>} */
export const configReady = (async () => {
  try {
    const res = await fetch(API_BASE + '/api/app-config.php');
    const json = await res.json();
    if (!json.ok) throw new Error(json.error || 'Config ophalen mislukt');
    const d = json.data;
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
