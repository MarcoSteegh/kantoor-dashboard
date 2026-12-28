// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

const modalMocks = vi.hoisted(() => ({
  showModal: vi.fn(),
  hideModal: vi.fn(),
  clearModalGuard: vi.fn(),
  refreshModalSnapshotFields: vi.fn(),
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
  refreshModalSnapshotFields: modalMocks.refreshModalSnapshotFields,
}));

vi.mock('../assets/render.ts', () => ({
  apiCall: renderMocks.apiCall,
}));

vi.mock('../assets/store.ts', () => ({ store: storeMocks }));

const apiMocks = vi.hoisted(() => ({
  fetchWwftOfficeCompliance: vi.fn(),
  fetchWwftOfficeDocuments: vi.fn(),
  fetchWwftStaffCompliance: vi.fn(),
  fetchWwftUsers: vi.fn(),
  notifyWwftChanged: vi.fn(),
  saveWwftOfficeCompliance: vi.fn(),
  saveWwftOfficeDocument: vi.fn(),
  saveWwftStaffCompliance: vi.fn(),
}));

vi.mock('../assets/wwft-api.ts', () => ({
  fetchWwftOfficeCompliance: apiMocks.fetchWwftOfficeCompliance,
  fetchWwftOfficeDocuments: apiMocks.fetchWwftOfficeDocuments,
  fetchWwftStaffCompliance: apiMocks.fetchWwftStaffCompliance,
  fetchWwftUsers: apiMocks.fetchWwftUsers,
  notifyWwftChanged: apiMocks.notifyWwftChanged,
  saveWwftOfficeCompliance: apiMocks.saveWwftOfficeCompliance,
  saveWwftOfficeDocument: apiMocks.saveWwftOfficeDocument,
  saveWwftStaffCompliance: apiMocks.saveWwftStaffCompliance,
}));

import {
  loadWwftComplianceSettings,
  openWwftComplianceModal,
  saveWwftComplianceSettings,
  saveWwftOfficeDocument,
  syncWwftComplianceSectionVisibility,
} from '../assets/wwft-compliance-admin.ts';

const SETTINGS = {
  requireSecondReviewForHigh: true,
  defaultReviewerId: 7,
  retentionYears: 7,
  retentionYearsMin: 1,
  retentionYearsMax: 50,
  retentionPolicyReference: 'Beleid v1',
  dailyPolicymaker: { name: 'Marco Steegh', position: 'directeur', since: '2020-01-01' },
  complianceOfficer: { name: 'Marco Steegh', timeAvailable: '4 uur per week', authority: 'inzage in alle dossiers' },
  auditFunction: { auditor: 'Extern Kantoor', lastReviewAt: '2026-03-01', nextReviewAt: '2027-03-01', reportReference: 'RAP-2026-1' },
  whistleblowing: { contact: 'Vertrouwenspersoon', procedureRef: 'Handboek p. 12' },
  sanctionsScreening: { lastScreenedAt: '2026-09-01', scope: 'alle relaties', result: 'geen hits' },
};

const STAFF = [
  {
    userId: 7,
    userName: 'Jan Jansen',
    trainingTopic: 'Wwft-basis',
    trainingAt: '2026-09-15',
    screenedAt: '2026-01-10',
    screeningResult: 'geen bijzonderheden',
    vogValidUntil: '2029-01-10',
  },
  {
    userId: 9,
    userName: 'Piet Piersma',
    trainingTopic: null,
    trainingAt: null,
    screenedAt: null,
    screeningResult: null,
    vogValidUntil: null,
  },
];

function renderForm(): void {
  document.body.innerHTML = `
    <div id="settings-wwft-compliance"></div>
    <div id="wwft-compliance-error" style="display:none"></div>
    <input type="number" id="wwft-compliance-retention" min="1" max="50" />
    <input type="text" id="wwft-compliance-policy-ref" />
    <input type="text" id="wwft-compliance-policymaker-name" />
    <input type="text" id="wwft-compliance-policymaker-position" />
    <input type="date" id="wwft-compliance-policymaker-since" />
    <input type="text" id="wwft-compliance-officer-name" />
    <input type="text" id="wwft-compliance-officer-time" />
    <input type="text" id="wwft-compliance-officer-authority" />
    <input type="text" id="wwft-compliance-audit-auditor" />
    <input type="date" id="wwft-compliance-audit-last" />
    <input type="date" id="wwft-compliance-audit-next" />
    <input type="text" id="wwft-compliance-audit-report" />
    <input type="text" id="wwft-compliance-whistle-contact" />
    <input type="text" id="wwft-compliance-whistle-procedure" />
    <input type="date" id="wwft-compliance-sanctions-last" />
    <input type="text" id="wwft-compliance-sanctions-scope" />
    <input type="text" id="wwft-compliance-sanctions-result" />
    <div id="wwft-compliance-staff"></div>
    <p class="field-hint" id="wwft-compliance-completeness"></p>
    <input type="checkbox" id="wwft-compliance-second-review" />
    <select id="wwft-compliance-reviewer"></select>
    <div id="wwft-compliance-documents"></div>
    <select id="wwft-compliance-doc-type">
      <option value="risk_assessment">Kantoorbrede risicoanalyse</option>
      <option value="policy">Schriftelijk risicobeleid</option>
    </select>
    <input type="text" id="wwft-compliance-doc-version" />
    <input type="text" id="wwft-compliance-doc-title" />
    <textarea id="wwft-compliance-doc-summary"></textarea>
    <input type="date" id="wwft-compliance-doc-approved" />
    <input type="date" id="wwft-compliance-doc-effective" />
    <input type="date" id="wwft-compliance-doc-review" />
    <input type="text" id="wwft-compliance-doc-evidence" />
  `;
}

describe('wwft-compliance-admin', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    storeMocks.currentUser = { id: 1, name: 'Beheerder', role: 'beheerder' };
    renderForm();
    apiMocks.fetchWwftOfficeCompliance.mockResolvedValue(SETTINGS);
    apiMocks.fetchWwftStaffCompliance.mockResolvedValue(STAFF);
    apiMocks.fetchWwftUsers.mockResolvedValue([
      { id: 7, name: 'Jan Jansen' },
      { id: 9, name: 'Piet Piersma' },
    ]);
    apiMocks.saveWwftOfficeCompliance.mockImplementation(async (s: unknown) => s as typeof SETTINGS);
    apiMocks.saveWwftStaffCompliance.mockImplementation(async () => 2);
    apiMocks.fetchWwftOfficeDocuments.mockResolvedValue([]);
    apiMocks.saveWwftOfficeDocument.mockResolvedValue({ id: 3 });
  });

  it('vult het formulier met de opgehaalde instellingen', async () => {
    await loadWwftComplianceSettings();
    const retention = document.getElementById('wwft-compliance-retention') as HTMLInputElement;
    const second = document.getElementById('wwft-compliance-second-review') as HTMLInputElement;
    const reviewer = document.getElementById('wwft-compliance-reviewer') as HTMLSelectElement;
    const policyRef = document.getElementById('wwft-compliance-policy-ref') as HTMLInputElement;
    expect(retention.value).toBe('7');
    expect(second.checked).toBe(true);
    expect(reviewer.value).toBe('7');
    expect(policyRef.value).toBe('Beleid v1');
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
    (document.getElementById('wwft-compliance-policy-ref') as HTMLInputElement).value = '  Nieuw beleid  ';
    (document.getElementById('wwft-compliance-policymaker-name') as HTMLInputElement).value = 'Marco Steegh';
    await saveWwftComplianceSettings();
    expect(apiMocks.saveWwftOfficeCompliance).toHaveBeenCalledWith({
      requireSecondReviewForHigh: false,
      defaultReviewerId: null,
      retentionYears: 9,
      retentionPolicyReference: 'Nieuw beleid',
      dailyPolicymaker: { name: 'Marco Steegh', position: 'directeur', since: '2020-01-01' },
      complianceOfficer: {
        name: 'Marco Steegh',
        timeAvailable: '4 uur per week',
        authority: 'inzage in alle dossiers',
      },
      auditFunction: {
        auditor: 'Extern Kantoor',
        lastReviewAt: '2026-03-01',
        nextReviewAt: '2027-03-01',
        reportReference: 'RAP-2026-1',
      },
      whistleblowing: { contact: 'Vertrouwenspersoon', procedureRef: 'Handboek p. 12' },
      sanctionsScreening: { lastScreenedAt: '2026-09-01', scope: 'alle relaties', result: 'geen hits' },
    });
    // Medewerkersrijen gaan in dezelfde opslag mee.
    expect(apiMocks.saveWwftStaffCompliance).toHaveBeenCalled();
    const staffArg = apiMocks.saveWwftStaffCompliance.mock.calls[0][0] as Array<Record<string, unknown>>;
    expect(staffArg).toHaveLength(2);
    expect(staffArg[0]).toMatchObject({ userId: 7, trainingTopic: 'Wwft-basis', vogValidUntil: '2029-01-10' });
    expect(staffArg[1]).toMatchObject({ userId: 9, trainingTopic: null });
  });

  it('vult bestuur, functies en meldpunt met de opgehaalde instellingen', async () => {
    await loadWwftComplianceSettings();
    const value = (id: string): string =>
      (document.getElementById(id) as HTMLInputElement).value;
    expect(value('wwft-compliance-policymaker-name')).toBe('Marco Steegh');
    expect(value('wwft-compliance-policymaker-position')).toBe('directeur');
    expect(value('wwft-compliance-officer-time')).toBe('4 uur per week');
    expect(value('wwft-compliance-audit-auditor')).toBe('Extern Kantoor');
    expect(value('wwft-compliance-whistle-contact')).toBe('Vertrouwenspersoon');
    expect(value('wwft-compliance-sanctions-scope')).toBe('alle relaties');
  });

  it('toont de personeelstabel en de compleetheid', async () => {
    await loadWwftComplianceSettings();
    const rows = document.querySelectorAll('#wwft-compliance-staff tr[data-user-id]');
    expect(rows).toHaveLength(2);
    const firstTopic = document.querySelector<HTMLInputElement>(
      '#wwft-compliance-staff tr[data-user-id="7"] [data-field="trainingTopic"]',
    );
    expect(firstTopic?.value).toBe('Wwft-basis');
    expect(document.getElementById('wwft-compliance-completeness')?.textContent).toContain(
      '5 van 5',
    );
    expect(document.getElementById('wwft-compliance-completeness')?.textContent).toContain(
      '1 van 2',
    );
  });
  it('stuurt null voor een lege beleidsverwijzing', async () => {
    await loadWwftComplianceSettings();
    (document.getElementById('wwft-compliance-policy-ref') as HTMLInputElement).value = '   ';
    await saveWwftComplianceSettings();
    expect(apiMocks.saveWwftOfficeCompliance).toHaveBeenCalledWith(
      expect.objectContaining({ retentionPolicyReference: null }),
    );
  });

  it('sluit het paneel na een geslaagde opslag', async () => {    await loadWwftComplianceSettings();
    await saveWwftComplianceSettings();
    expect(modalMocks.hideModal).toHaveBeenCalledWith('wwft-compliance-modal');
    expect(modalMocks.clearModalGuard).toHaveBeenCalledWith('wwft-compliance-modal');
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
    expect(apiMocks.fetchWwftOfficeDocuments).toHaveBeenCalled();
  });

  describe('kantoordocumenten', () => {
    const DOCS = [
      {
        id: 1,
        doc_type: 'risk_assessment',
        version: '2026.1',
        title: 'KRA 2026',
        summary: null,
        approved_by: 1,
        approved_at: '2026-01-15',
        effective_date: '2026-01-15',
        review_due_date: '2027-01-15',
        evidence_reference: null,
        created_at: '2026-01-15 10:00:00',
        is_current: true,
        is_overdue: false,
      },
      {
        id: 2,
        doc_type: 'policy',
        version: '2024.1',
        title: 'Oud beleid',
        summary: null,
        approved_by: 1,
        approved_at: '2024-01-15',
        effective_date: '2024-01-15',
        review_due_date: '2020-01-15',
        evidence_reference: null,
        created_at: '2024-01-15 10:00:00',
        is_current: true,
        is_overdue: true,
      },
    ];

    it('toont de huidige KRA en het beleid met status', async () => {
      apiMocks.fetchWwftOfficeDocuments.mockResolvedValue(DOCS);
      await loadWwftComplianceSettings();
      const list = document.getElementById('wwft-compliance-documents') as HTMLElement;
      expect(list.textContent).toContain('KRA 2026');
      expect(list.textContent).toContain('Oud beleid');
      expect(list.textContent).toContain('reviewdatum verstreken');
    });

    it('meldt een ontbrekend document als signaal', async () => {
      apiMocks.fetchWwftOfficeDocuments.mockResolvedValue([]);
      await loadWwftComplianceSettings();
      const list = document.getElementById('wwft-compliance-documents') as HTMLElement;
      expect(list.textContent).toContain('niet vastgelegd');
    });

    it('stuurt een nieuwe versie met alle velden', async () => {
      await loadWwftComplianceSettings();
      (document.getElementById('wwft-compliance-doc-type') as HTMLSelectElement).value = 'policy';
      (document.getElementById('wwft-compliance-doc-version') as HTMLInputElement).value = '2026.2';
      (document.getElementById('wwft-compliance-doc-title') as HTMLInputElement).value = 'Beleid 2026.2';
      (document.getElementById('wwft-compliance-doc-summary') as HTMLTextAreaElement).value = 'Actualisatie';
      (document.getElementById('wwft-compliance-doc-approved') as HTMLInputElement).value = '2026-10-01';
      (document.getElementById('wwft-compliance-doc-review') as HTMLInputElement).value = '2027-10-01';
      await saveWwftOfficeDocument();
      expect(apiMocks.saveWwftOfficeDocument).toHaveBeenCalledWith({
        doc_type: 'policy',
        version: '2026.2',
        title: 'Beleid 2026.2',
        summary: 'Actualisatie',
        approved_at: '2026-10-01',
        effective_date: null,
        review_due_date: '2027-10-01',
        evidence_reference: null,
      });
    });

    it('weigert zonder versie of titel', async () => {
      await loadWwftComplianceSettings();
      await saveWwftOfficeDocument();
      expect(apiMocks.saveWwftOfficeDocument).not.toHaveBeenCalled();
      const error = document.getElementById('wwft-compliance-error') as HTMLElement;
      expect(error.style.display).toBe('block');
    });

    it('leegt het formulier na een geslaagde vastlegging', async () => {
      await loadWwftComplianceSettings();
      (document.getElementById('wwft-compliance-doc-version') as HTMLInputElement).value = '2026.2';
      (document.getElementById('wwft-compliance-doc-title') as HTMLInputElement).value = 'Beleid 2026.2';
      await saveWwftOfficeDocument();
      expect((document.getElementById('wwft-compliance-doc-version') as HTMLInputElement).value).toBe('');
      expect((document.getElementById('wwft-compliance-doc-title') as HTMLInputElement).value).toBe('');
      expect(apiMocks.fetchWwftOfficeDocuments).toHaveBeenCalledTimes(2);
    });

    it('bewaart de wijzigingsstatus voor de overige compliancevelden na een documentopslag', async () => {
      await loadWwftComplianceSettings();
      modalMocks.clearModalGuard.mockClear();
      (document.getElementById('wwft-compliance-doc-type') as HTMLSelectElement).value = 'policy';
      (document.getElementById('wwft-compliance-doc-version') as HTMLInputElement).value = '2026.2';
      (document.getElementById('wwft-compliance-doc-title') as HTMLInputElement).value = 'Beleid 2026.2';
      await saveWwftOfficeDocument();
      expect(apiMocks.saveWwftOfficeDocument).toHaveBeenCalled();
      expect(modalMocks.clearModalGuard).not.toHaveBeenCalledWith('wwft-compliance-modal');
      expect(modalMocks.refreshModalSnapshotFields).toHaveBeenCalledWith(
        'wwft-compliance-modal',
        expect.stringContaining('#wwft-compliance-doc-version'),
      );
    });

    it('ververst het overzicht na een geslaagde vastlegging', async () => {
      await loadWwftComplianceSettings();
      (document.getElementById('wwft-compliance-doc-version') as HTMLInputElement).value = '2026.2';
      (document.getElementById('wwft-compliance-doc-title') as HTMLInputElement).value = 'Beleid 2026.2';
      await saveWwftOfficeDocument();
      // Het overzicht leest de documenten één keer bij het laden; zonder dit
      // signaal zou de banner de oude stand blijven tonen.
      expect(apiMocks.notifyWwftChanged).toHaveBeenCalled();
    });

    it('ververst het overzicht niet als het vastleggen mislukt', async () => {
      renderMocks.apiCall.mockImplementationOnce(async () => null);
      await loadWwftComplianceSettings();
      (document.getElementById('wwft-compliance-doc-version') as HTMLInputElement).value = '2026.2';
      (document.getElementById('wwft-compliance-doc-title') as HTMLInputElement).value = 'Beleid 2026.2';
      await saveWwftOfficeDocument();
      expect(apiMocks.notifyWwftChanged).not.toHaveBeenCalled();
    });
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
