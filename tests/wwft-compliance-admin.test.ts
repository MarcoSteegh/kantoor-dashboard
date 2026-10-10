// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

const modalMocks = vi.hoisted(() => ({
  showModal: vi.fn(),
  hideModal: vi.fn(),
  clearModalGuard: vi.fn(),
}));

const renderMocks = vi.hoisted(() => ({
  apiCall: vi.fn(async (fn: () => Promise<unknown>) => fn()),
}));

const storeMocks = vi.hoisted(() => ({
  currentUser: { id: 1, name: 'Beheerder', role: 'beheerder' } as { id: number; name: string; role: string } | null,
}));

vi.mock('../assets/modal.ts', () => ({
  showModal: modalMocks.showModal,
  hideModal: modalMocks.hideModal,
  clearModalGuard: modalMocks.clearModalGuard,
}));

vi.mock('../assets/render.ts', () => ({
  apiCall: renderMocks.apiCall,
}));

vi.mock('../assets/store.ts', () => ({ store: storeMocks }));

const apiMocks = vi.hoisted(() => ({
  fetchWwftOfficeCompliance: vi.fn(),
  fetchWwftUsers: vi.fn(),
  saveWwftOfficeCompliance: vi.fn(),
}));

vi.mock('../assets/wwft-api.ts', () => ({
  fetchWwftOfficeCompliance: apiMocks.fetchWwftOfficeCompliance,
  fetchWwftUsers: apiMocks.fetchWwftUsers,
  saveWwftOfficeCompliance: apiMocks.saveWwftOfficeCompliance,
}));

import {
  loadWwftComplianceSettings,
  openWwftComplianceModal,
  saveWwftComplianceSettings,
  syncWwftComplianceSectionVisibility,
} from '../assets/wwft-compliance-admin.ts';

const SETTINGS = {
  requireSecondReviewForHigh: true,
  defaultReviewerId: 7,
  retentionYears: 7,
  retentionYearsMin: 1,
  retentionYearsMax: 50,
};

function renderForm(): void {
  document.body.innerHTML = `
    <div id="settings-wwft-compliance"></div>
    <div id="wwft-compliance-error" style="display:none"></div>
    <input type="number" id="wwft-compliance-retention" min="1" max="50" />
    <input type="checkbox" id="wwft-compliance-second-review" />
    <select id="wwft-compliance-reviewer"></select>
  `;
}

describe('wwft-compliance-admin', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    storeMocks.currentUser = { id: 1, name: 'Beheerder', role: 'beheerder' };
    renderForm();
    apiMocks.fetchWwftOfficeCompliance.mockResolvedValue(SETTINGS);
    apiMocks.fetchWwftUsers.mockResolvedValue([
      { id: 7, name: 'Jan Jansen' },
      { id: 9, name: 'Piet Piersma' },
    ]);
    apiMocks.saveWwftOfficeCompliance.mockImplementation(async (s: unknown) => s as typeof SETTINGS);
  });

  it('vult het formulier met de opgehaalde instellingen', async () => {
    await loadWwftComplianceSettings();
    const retention = document.getElementById('wwft-compliance-retention') as HTMLInputElement;
    const second = document.getElementById('wwft-compliance-second-review') as HTMLInputElement;
    const reviewer = document.getElementById('wwft-compliance-reviewer') as HTMLSelectElement;
    expect(retention.value).toBe('7');
    expect(second.checked).toBe(true);
    expect(reviewer.value).toBe('7');
  });

  it('neemt de grenzen van de bewaartermijn over van de server', async () => {
    apiMocks.fetchWwftOfficeCompliance.mockResolvedValue({ ...SETTINGS, retentionYearsMin: 2, retentionYearsMax: 25 });
    await loadWwftComplianceSettings();
    const retention = document.getElementById('wwft-compliance-retention') as HTMLInputElement;
    expect(retention.min).toBe('2');
    expect(retention.max).toBe('25');
  });

  it('toont de lege reviewer-optie en de medewerkers', async () => {
    await loadWwftComplianceSettings();
    const reviewer = document.getElementById('wwft-compliance-reviewer') as HTMLSelectElement;
    const labels = [...reviewer.options].map((o) => o.textContent);
    expect(labels).toEqual(['Geen standaard-reviewer', 'Jan Jansen', 'Piet Piersma']);
  });

  it('stuurt de waarden van het formulier bij het opslaan', async () => {
    await loadWwftComplianceSettings();
    (document.getElementById('wwft-compliance-retention') as HTMLInputElement).value = '9';
    (document.getElementById('wwft-compliance-second-review') as HTMLInputElement).checked = false;
    (document.getElementById('wwft-compliance-reviewer') as HTMLSelectElement).value = '';
    await saveWwftComplianceSettings();
    expect(apiMocks.saveWwftOfficeCompliance).toHaveBeenCalledWith({
      requireSecondReviewForHigh: false,
      defaultReviewerId: null,
      retentionYears: 9,
    });
  });

  it('sluit het paneel na een geslaagde opslag', async () => {
    await loadWwftComplianceSettings();
    await saveWwftComplianceSettings();
    expect(modalMocks.hideModal).toHaveBeenCalledWith('wwft-compliance-modal');
  });

  it('weigert een bewaartermijn buiten de grenzen zonder te versturen', async () => {
    await loadWwftComplianceSettings();
    (document.getElementById('wwft-compliance-retention') as HTMLInputElement).value = '51';
    await saveWwftComplianceSettings();
    expect(apiMocks.saveWwftOfficeCompliance).not.toHaveBeenCalled();
    const error = document.getElementById('wwft-compliance-error') as HTMLElement;
    expect(error.style.display).toBe('block');
    expect(error.textContent).toContain('tussen 1 en 50');
  });

  it('weigert een niet-gehele bewaartermijn', async () => {
    await loadWwftComplianceSettings();
    (document.getElementById('wwft-compliance-retention') as HTMLInputElement).value = '4.5';
    await saveWwftComplianceSettings();
    expect(apiMocks.saveWwftOfficeCompliance).not.toHaveBeenCalled();
  });

  it('laat het paneel open als het opslaan mislukt', async () => {
    renderMocks.apiCall.mockImplementationOnce(async () => null);
    await loadWwftComplianceSettings();
    await saveWwftComplianceSettings();
    expect(modalMocks.hideModal).not.toHaveBeenCalled();
  });

  it('opent het paneel en laadt de instellingen', async () => {
    await openWwftComplianceModal();
    expect(modalMocks.showModal).toHaveBeenCalledWith('wwft-compliance-modal');
    expect(apiMocks.fetchWwftOfficeCompliance).toHaveBeenCalled();
  });

  it('toont de sectie alleen aan de beheerder', () => {
    const section = document.getElementById('settings-wwft-compliance') as HTMLElement;
    syncWwftComplianceSectionVisibility();
    expect(section.style.display).toBe('');
    storeMocks.currentUser = { id: 2, name: 'Medewerker', role: 'medewerker' };
    syncWwftComplianceSectionVisibility();
    expect(section.style.display).toBe('none');
  });
});
