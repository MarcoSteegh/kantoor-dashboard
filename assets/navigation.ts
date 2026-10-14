import { store } from './store.ts';
import { trackUsage } from './usage.ts';
import { saveTabFilters, applyTabFilters } from './tab-filters.ts';
import { parseHash, buildHash, isValidMode } from './routing.ts';
import { renderDashboard, refreshDashboardNews, startNewsPolling, stopNewsPolling } from './dashboard.ts';
import { renderCredentialsList, loadCredentials } from './credentials.ts';
import { initMappenstructuur } from './mappenstructuur.ts';
import { initTemplates } from './templates.ts';
import { renderAIPrompts } from './ai.ts';
import { renderKanban, renderCalendar, renderSummary } from './render.ts';
import { refreshPlanningViews } from './planning.ts';

let wwftModule: typeof import('./wwft.ts') | null = null;
let wwftOverviewLoaded = false;

// Wanneer switchMode() direct een sub-tab activeert, wordt alleen de module
// gelogd (niet ook de automatisch geopende eerste sub-tab).
let suppressNextTab = false;

export function refreshViews(): void {
  if (store.currentMode === 'dashboard') {
    renderDashboard();
    void refreshDashboardNews();
    startNewsPolling();
  } else if (store.currentMode === 'credentials') {
    renderCredentialsList();
  } else if (store.currentMode === 'ai') {
    renderAIPrompts();
  } else if (store.currentMode === 'wwft') {
    if (wwftModule) wwftModule.initWwft();
  } else if (store.currentMode === 'dossiers') {
    renderKanban();
    renderCalendar();
    renderSummary();
  } else {
    refreshPlanningViews();
  }
}

export function switchTab(tabName: string, el: HTMLElement | null): void {
  if (suppressNextTab) {
    suppressNextTab = false;
  } else {
    trackUsage(store.currentMode, tabName);
  }
  const prevTab = store.currentViewId;
  store.currentViewId = tabName;
  document
    .querySelectorAll('.tab')
    .forEach((t) => {
      t.classList.remove('active');
      t.setAttribute('aria-selected', 'false');
      t.setAttribute('tabindex', '-1');
    });
  if (el) {
    el.classList.add('active');
    el.setAttribute('aria-selected', 'true');
    el.setAttribute('tabindex', '0');
  }
  document.querySelectorAll('.view').forEach((v) => {
    (v as HTMLElement).style.display = 'none';
  });
  const view = document.getElementById(`view-${tabName}`);
  if (view) view.style.display = 'flex';
  if (store.currentMode === 'dossiers' && prevTab !== tabName) {
    saveTabFilters(prevTab);
    applyTabFilters(tabName);
  }
  updateHash();
  refreshViews();
}

export function updateHash(): void {
  const h = buildHash(store.currentMode, store.currentViewId);
  if (location.hash !== h) location.hash = h;
}

export async function restoreFromHash(): Promise<void> {
  const { mode, tab } = parseHash(location.hash);
  if (isValidMode(mode)) await switchMode(mode);
  if (tab && tab !== 'planning-year') {
    const el = document.querySelector<HTMLElement>(`.tab[data-tab="${tab}"]`);
    if (el) switchTab(tab, el);
  }
}

export async function switchMode(mode: string): Promise<void> {
  store.currentMode = mode;
  trackUsage(mode);
  document.body.classList.toggle('mode-planning', mode === 'planning');
  document.body.classList.toggle('mode-dashboard', mode === 'dashboard');
  document.body.classList.toggle('mode-credentials', mode === 'credentials');
  document.body.classList.toggle(
    'mode-mappenstructuur',
    mode === 'mappenstructuur',
  );
  document.body.classList.toggle('mode-templates', mode === 'templates');
  document.body.classList.toggle('mode-ai', mode === 'ai');
  document.body.classList.toggle('mode-wwft', mode === 'wwft');
  document
    .querySelectorAll('.main-tab')
    .forEach((t) => {
      t.classList.remove('active');
      t.setAttribute('aria-selected', 'false');
      t.setAttribute('tabindex', '-1');
    });
  const mainTab = document.querySelector(`.main-tab[data-mode="${mode}"]`);
  if (mainTab) {
    mainTab.classList.add('active');
    mainTab.setAttribute('aria-selected', 'true');
    mainTab.setAttribute('tabindex', '0');
  }

  // Hide all views first
  document.querySelectorAll('.view').forEach((v) => {
    (v as HTMLElement).style.display = 'none';
  });
  const tabs = document.getElementById('tabs-dossiers');
  const planningTabs = document.getElementById('tabs-planning');
  if (tabs) tabs.style.display = 'none';
  if (planningTabs) planningTabs.style.display = 'none';

  if (mode === 'dashboard') {
    const dashboardView = document.getElementById('view-dashboard');
    if (dashboardView) dashboardView.style.display = 'flex';
    renderDashboard();
    void refreshDashboardNews();
  } else if (mode === 'credentials') {
    const credView = document.getElementById('view-credentials');
    if (credView) credView.style.display = 'flex';
    void loadCredentials();
  } else if (mode === 'mappenstructuur') {
    const folderView = document.getElementById('view-mappenstructuur');
    if (folderView) folderView.style.display = 'flex';
    initMappenstructuur();
  } else if (mode === 'templates') {
    const tplView = document.getElementById('view-templates');
    if (tplView) tplView.style.display = 'flex';
    initTemplates();
  } else if (mode === 'ai') {
    const aiView = document.getElementById('view-ai');
    if (aiView) aiView.style.display = 'flex';
    renderAIPrompts();
  } else if (mode === 'wwft') {
    const wwftView = document.getElementById('view-wwft');
    if (wwftView) wwftView.style.display = 'flex';
    // Lazy-load WWFT module
    if (!wwftModule) {
      wwftModule = await import('./wwft.ts');
    }
    if (!wwftOverviewLoaded) {
      await import('./components/wwft-overview.ts');
      wwftOverviewLoaded = true;
    }
    wwftModule.initWwft();
  } else if (mode === 'dossiers') {
    if (tabs) tabs.style.display = '';
    const firstTab = document.querySelector<HTMLElement>('#tabs-dossiers .tab');
    suppressNextTab = true;
    if (firstTab && firstTab.dataset.tab)
      switchTab(firstTab.dataset.tab, firstTab);
    else switchTab('kanban', null);
  } else {
    if (planningTabs) planningTabs.style.display = '';
    const firstTab = document.querySelector<HTMLElement>(
      '#tabs-planning .tab[data-tab]',
    );
    suppressNextTab = true;
    if (firstTab && firstTab.dataset.tab)
      switchTab(firstTab.dataset.tab, firstTab);
    else switchTab('planning', null);
  }
  updateHash();
  // Live nieuws alleen zolang het dashboard zichtbaar is; elders stopt de
  // poll, zodat afwezige gebruikers niets als gezien markeren.
  if (mode === 'dashboard') startNewsPolling();
  else stopNewsPolling();
}
