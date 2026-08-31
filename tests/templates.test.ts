// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

const modalMocks = vi.hoisted(() => ({
  showModal: vi.fn(),
  hideModal: vi.fn(),
  clearModalGuard: vi.fn(),
}));

const confirmMocks = vi.hoisted(() => ({
  askConfirm: vi.fn(),
}));

const renderMocks = vi.hoisted(() => ({
  showNotice: vi.fn(),
}));

vi.mock('../assets/config.ts', () => ({
  API_BASE: '/kantoor-dashboard',
}));

vi.mock('../assets/modal.ts', () => ({
  showModal: modalMocks.showModal,
  hideModal: modalMocks.hideModal,
  clearModalGuard: modalMocks.clearModalGuard,
}));

vi.mock('../assets/render.ts', () => ({
  showNotice: renderMocks.showNotice,
}));

vi.mock('../assets/confirm.ts', () => ({
  askConfirm: confirmMocks.askConfirm,
}));

const TPL = {
  id: 7,
  name: 'Concept VPB <div>',
  category: 'fiscaal',
  type: 'template' as const,
  file_type: 'docx',
  variables: ['naam'],
  is_pinned: false,
  updated_at: '2026-08-01 10:00:00',
  uploaded_by: 1,
  created_at: '2026-07-01 10:00:00',
};

const DOC = {
  id: 8,
  name: 'Personeelshandboek',
  category: 'overig',
  type: 'document' as const,
  file_type: 'pdf',
  variables: [],
  is_pinned: true,
  updated_at: null,
  uploaded_by: 1,
  created_at: '2026-07-01 10:00:00',
};

type FetchCall = (url: string, init?: RequestInit) => Promise<unknown>;

function stubFetch(handler: FetchCall): ReturnType<typeof vi.fn> {
  const mock = vi.fn(async (url: string, init?: RequestInit) => {
    const result = await handler(url, init);
    const r = result as { ok?: boolean; json?: unknown; blob?: Blob };
    return {
      ok: r.ok ?? true,
      status: r.ok === false ? 400 : 200,
      json: async () => r.json ?? {},
      blob: async () => r.blob ?? new Blob(),
    };
  });
  vi.stubGlobal('fetch', mock);
  return mock;
}

const okJson = (data: unknown) => ({ ok: true, json: { ok: true, data } });

function setupDOM(): void {
  document.body.innerHTML = `
    <input id="templates-search">
    <select id="templates-category-filter"></select>
    <select id="templates-type-filter">
      <option value="">Alle types</option>
      <option value="template">Sjablonen</option>
      <option value="document">Vaste documenten</option>
    </select>
    <div id="templates-list"></div>
    <input id="template-edit-name">
    <select id="template-edit-category"></select>
    <div id="template-edit-modal"></div>
    <input id="template-name">
    <input id="template-file">
    <select id="template-category">
      <option value="overig">Overig</option>
    </select>
    <select id="template-type">
      <option value="template">Sjabloon</option>
      <option value="document">Vast document</option>
    </select>
    <div id="template-type-hint"></div>
    <div id="template-upload-modal"></div>
    <div id="template-preview-title"></div>
    <iframe id="template-preview-frame"></iframe>
    <div id="template-preview-modal"></div>
  `;
}

type TemplatesModule = typeof import('../assets/templates.ts');
let tpl: TemplatesModule;
let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(async () => {
  vi.resetModules();
  vi.clearAllMocks();
  setupDOM();
  Object.defineProperty(URL, 'createObjectURL', {
    value: vi.fn(() => 'blob:test'),
    configurable: true,
  });
  Object.defineProperty(URL, 'revokeObjectURL', {
    value: vi.fn(),
    configurable: true,
  });
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  tpl = await import('../assets/templates.ts');
  fetchMock = stubFetch(() =>
    okJson({ templates: [TPL], categories: ['fiscaal', 'overig'] }),
  );
});

describe('templates.ts', () => {
  it('loadTemplates haalt op, rendert en ontsnapt HTML', async () => {
    await tpl.loadTemplates();

    const list = document.getElementById('templates-list');
    expect(list?.textContent).toContain('Concept VPB <div>');
    expect(list?.innerHTML).toContain('&lt;div&gt;');
    expect(
      list?.querySelector('[data-on="edit-template"]')?.getAttribute('data-id'),
    ).toBe('7');
    expect(list?.querySelector('[data-on="delete-template"]')).not.toBeNull();

    const filter = document.getElementById(
      'templates-category-filter',
    ) as HTMLSelectElement;
    expect(filter.options.length).toBe(3);
    expect(filter.options[1].textContent).toBe('Fiscaal');
  });

  it('loadTemplates rendert vaste documenten met preview-knop en pin-status', async () => {
    fetchMock = stubFetch(() =>
      okJson({ templates: [TPL, DOC], categories: [] }),
    );
    await tpl.loadTemplates();

    const list = document.getElementById('templates-list');
    expect(list?.textContent).toContain('Personeelshandboek');
    expect(list?.querySelector('[data-on="preview-template"]')).not.toBeNull();
    expect(list?.querySelector('.template-pin.active')).not.toBeNull();
    expect(list?.querySelector('.template-card.pinned')).not.toBeNull();
    expect(list?.textContent).toContain('1 variabel(en) gedetecteerd');
  });

  it('loadTemplates toont een lege-melding zonder sjablonen', async () => {
    fetchMock = stubFetch(() => okJson({ templates: [], categories: [] }));
    await tpl.loadTemplates();

    const list = document.getElementById('templates-list');
    expect(list?.textContent).toContain(
      'Geen sjablonen of documenten gevonden.',
    );
  });

  it('loadTemplates toont een type-specifieke lege-melding', async () => {
    fetchMock = stubFetch(() => okJson({ templates: [], categories: [] }));
    (
      document.getElementById('templates-type-filter') as HTMLSelectElement
    ).value = 'document';
    await tpl.loadTemplates();

    expect(document.getElementById('templates-list')?.textContent).toContain(
      'Geen vaste documenten gevonden.',
    );
  });

  it('loadTemplates toont een foutmelding bij een netwerkfout', async () => {
    fetchMock.mockRejectedValueOnce(new Error('netwerk'));
    await tpl.loadTemplates();

    expect(renderMocks.showNotice).toHaveBeenCalledWith(
      'Fout bij ophalen sjablonen',
      'error',
    );
  });

  it('applyTemplatesFilters zoekt client-side zonder nieuwe fetch', async () => {
    fetchMock = stubFetch(() =>
      okJson({ templates: [TPL, DOC], categories: [] }),
    );
    await tpl.loadTemplates();
    const fetchCallsBefore = fetchMock.mock.calls.length;
    expect(document.getElementById('templates-list')?.textContent).toContain(
      'Personeelshandboek',
    );

    (
      document.getElementById('templates-search') as HTMLInputElement
    ).value = 'Personeel';
    tpl.applyTemplatesFilters();

    const list = document.getElementById('templates-list');
    expect(list?.textContent).toContain('Personeelshandboek');
    expect(list?.textContent).not.toContain('Concept VPB');
    expect(fetchMock.mock.calls.length).toBe(fetchCallsBefore);
  });

  it('applyTemplatesFilters respecteert de type-filter client-side', async () => {
    fetchMock = stubFetch(() =>
      okJson({ templates: [TPL, DOC], categories: [] }),
    );
    await tpl.loadTemplates();
    (
      document.getElementById('templates-type-filter') as HTMLSelectElement
    ).value = 'template';
    tpl.applyTemplatesFilters();

    const list = document.getElementById('templates-list');
    expect(list?.textContent).toContain('Concept VPB');
    expect(list?.textContent).not.toContain('Personeelshandboek');
  });

  it('openEditModal vult naam en categorie en toont de modal', async () => {
    await tpl.loadTemplates();
    tpl.openEditModal(TPL.id);

    expect(
      (document.getElementById('template-edit-name') as HTMLInputElement).value,
    ).toBe('Concept VPB <div>');
    const cat = document.getElementById(
      'template-edit-category',
    ) as HTMLSelectElement;
    expect(cat.value).toBe('fiscaal');
    expect(modalMocks.showModal).toHaveBeenCalledWith('template-edit-modal');
  });

  it('openEditModal doet niets bij onbekend id', () => {
    tpl.openEditModal(999);
    expect(modalMocks.showModal).not.toHaveBeenCalled();
  });

  it('saveTemplateEdit verstuurt PUT, sluit en herlaadt', async () => {
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
      if (init?.method === 'PUT') {
        return {
          ok: true,
          json: async () => ({
            ok: true,
            data: { id: TPL.id, name: 'Nieuw', category: 'accountancy' },
          }),
        };
      }
      return {
        ok: true,
        json: async () => ({
          ok: true,
          data: { templates: [TPL], categories: [] },
        }),
      };
    });
    await tpl.loadTemplates();
    tpl.openEditModal(TPL.id);

    (document.getElementById('template-edit-name') as HTMLInputElement).value =
      'Nieuw';
    (
      document.getElementById('template-edit-category') as HTMLSelectElement
    ).value = 'accountancy';
    await tpl.saveTemplateEdit();

    const putCall = fetchMock.mock.calls.find(
      ([, init]) => init?.method === 'PUT',
    );
    expect(putCall).toBeDefined();
    expect(putCall![0]).toBe('/kantoor-dashboard/api/templates.php?id=7');
    expect(JSON.parse((putCall![1] as RequestInit).body as string)).toEqual({
      name: 'Nieuw',
      category: 'accountancy',
    });
    expect(modalMocks.hideModal).toHaveBeenCalledWith('template-edit-modal');
    expect(modalMocks.clearModalGuard).toHaveBeenCalledWith(
      'template-edit-modal',
    );
    expect(renderMocks.showNotice).toHaveBeenCalledWith(
      'Document bijgewerkt.',
      'success',
    );
    expect(
      fetchMock.mock.calls.filter(([, init]) => init?.method !== 'PUT').length,
    ).toBeGreaterThan(0);
  });

  it('saveTemplateEdit toont foutmelding bij lege naam zonder PUT', async () => {
    await tpl.loadTemplates();
    tpl.openEditModal(TPL.id);

    (document.getElementById('template-edit-name') as HTMLInputElement).value =
      '';
    await tpl.saveTemplateEdit();

    expect(renderMocks.showNotice).toHaveBeenCalledWith(
      'Vul een naam in.',
      'error',
    );
    expect(
      fetchMock.mock.calls.some(([, init]) => init?.method === 'PUT'),
    ).toBe(false);
  });

  it('saveTemplateEdit toont foutmelding bij ontbrekende categorie zonder PUT', async () => {
    await tpl.loadTemplates();
    tpl.openEditModal(TPL.id);

    (
      document.getElementById('template-edit-category') as HTMLSelectElement
    ).value = '';
    await tpl.saveTemplateEdit();

    expect(renderMocks.showNotice).toHaveBeenCalledWith(
      'Kies een categorie.',
      'error',
    );
    expect(
      fetchMock.mock.calls.some(([, init]) => init?.method === 'PUT'),
    ).toBe(false);
  });

  it('saveTemplateEdit doet niets zonder actieve bewerking', async () => {
    await tpl.saveTemplateEdit();
    expect(renderMocks.showNotice).not.toHaveBeenCalled();
    expect(
      fetchMock.mock.calls.some(([, init]) => init?.method === 'PUT'),
    ).toBe(false);
  });

  it('saveTemplateEdit toont serverfout bij niet-ok respons', async () => {
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
      if (init?.method === 'PUT') {
        return {
          ok: true,
          json: async () => ({ ok: false, error: 'Kapotte server.' }),
        };
      }
      return {
        ok: true,
        json: async () => ({
          ok: true,
          data: { templates: [TPL], categories: [] },
        }),
      };
    });
    await tpl.loadTemplates();
    tpl.openEditModal(TPL.id);
    (document.getElementById('template-edit-name') as HTMLInputElement).value =
      'Nieuw';

    await tpl.saveTemplateEdit();

    expect(renderMocks.showNotice).toHaveBeenCalledWith(
      'Kapotte server.',
      'error',
    );
    expect(modalMocks.hideModal).not.toHaveBeenCalled();
  });

  it('saveTemplateEdit toont een foutmelding bij een netwerkfout', async () => {
    await tpl.loadTemplates();
    tpl.openEditModal(TPL.id);
    (document.getElementById('template-edit-name') as HTMLInputElement).value =
      'Nieuw';

    fetchMock.mockRejectedValueOnce(new Error('netwerk'));
    await tpl.saveTemplateEdit();

    expect(renderMocks.showNotice).toHaveBeenCalledWith(
      'Fout bij bijwerken.',
      'error',
    );
  });

  it('updateUploadTypeHint past accept en hint aan bij type-wijziging', () => {
    const typeEl = document.getElementById(
      'template-type',
    ) as HTMLSelectElement;
    const fileEl = document.getElementById('template-file') as HTMLInputElement;
    const hintEl = document.getElementById('template-type-hint');

    typeEl.value = 'document';
    tpl.updateUploadTypeHint();
    expect(fileEl.accept).toBe('.pdf,.docx,.xlsx');
    expect(hintEl?.textContent).toContain('Vast document');

    typeEl.value = 'template';
    tpl.updateUploadTypeHint();
    expect(fileEl.accept).toBe('.docx,.xlsx');
    expect(hintEl?.textContent).toContain('Sjabloon met variabelen');
  });

  it('updateUploadTypeHint doet niets zonder type-element', () => {
    (document.getElementById('template-type') as HTMLSelectElement).remove();
    expect(() => tpl.updateUploadTypeHint()).not.toThrow();
  });

  it('openUploadModal reset velden en vult de naam op basis van het bestand', () => {
    const nameEl = document.getElementById('template-name') as HTMLInputElement;
    const fileEl = document.getElementById('template-file') as HTMLInputElement;
    (nameEl as HTMLInputElement).value = 'oud';
    (fileEl as HTMLInputElement).value = 'x';

    tpl.openUploadModal();

    expect(nameEl.value).toBe('');
    expect(fileEl.value).toBe('');
    expect(
      (document.getElementById('template-category') as HTMLSelectElement).value,
    ).toBe('overig');
    expect(
      (document.getElementById('template-type') as HTMLSelectElement).value,
    ).toBe('template');
    expect(modalMocks.showModal).toHaveBeenCalledWith('template-upload-modal');

    Object.defineProperty(fileEl, 'files', {
      value: [new File(['x'], 'Jaarrekening 2025.docx')],
      configurable: true,
    });
    fileEl.onchange?.(new Event('change'));
    expect(nameEl.value).toBe('Jaarrekening 2025');

    Object.defineProperty(fileEl, 'files', { value: [], configurable: true });
    nameEl.value = 'blijft';
    fileEl.onchange?.(new Event('change'));
    expect(nameEl.value).toBe('blijft');
  });

  it('saveTemplate toont een foutmelding zonder naam of bestand', async () => {
    await tpl.saveTemplate();
    expect(renderMocks.showNotice).toHaveBeenCalledWith(
      'Vul een naam in.',
      'error',
    );

    (document.getElementById('template-name') as HTMLInputElement).value =
      'Test';
    await tpl.saveTemplate();
    expect(renderMocks.showNotice).toHaveBeenCalledWith(
      'Selecteer een bestand.',
      'error',
    );
  });

  it('saveTemplate uploadt een sjabloon via POST en herlaadt', async () => {
    const file = new File(['inhoud'], 'brief.docx');
    (document.getElementById('template-name') as HTMLInputElement).value =
      'Brief';
    Object.defineProperty(document.getElementById('template-file'), 'files', {
      value: [file],
      configurable: true,
    });

    fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
      if (init?.method === 'POST') {
        return {
          ok: true,
          json: async () => ({ ok: true, data: { replaced: false } }),
        };
      }
      return {
        ok: true,
        json: async () => ({
          ok: true,
          data: { templates: [TPL], categories: [] },
        }),
      };
    });

    await tpl.saveTemplate();

    const postCall = fetchMock.mock.calls.find(
      ([, init]) => init?.method === 'POST',
    );
    expect(postCall).toBeDefined();
    const formData = (postCall![1] as RequestInit).body as FormData;
    expect(formData.get('name')).toBe('Brief');
    expect(formData.get('category')).toBe('overig');
    expect(formData.get('type')).toBe('template');
    expect(formData.get('template_file')).toBe(file);
    expect(renderMocks.showNotice).toHaveBeenCalledWith(
      'Sjabloon geüpload.',
      'success',
    );
    expect(modalMocks.hideModal).toHaveBeenCalledWith('template-upload-modal');
    expect(modalMocks.clearModalGuard).toHaveBeenCalledWith(
      'template-upload-modal',
    );
  });

  it('saveTemplate uploadt een document en meldt vervanging', async () => {
    const file = new File(['inhoud'], 'handboek.pdf');
    (document.getElementById('template-name') as HTMLInputElement).value =
      'Handboek';
    (document.getElementById('template-type') as HTMLSelectElement).value =
      'document';
    Object.defineProperty(document.getElementById('template-file'), 'files', {
      value: [file],
      configurable: true,
    });

    fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
      if (init?.method === 'POST') {
        return {
          ok: true,
          json: async () => ({ ok: true, data: { replaced: true } }),
        };
      }
      return {
        ok: true,
        json: async () => ({
          ok: true,
          data: { templates: [TPL], categories: [] },
        }),
      };
    });

    await tpl.saveTemplate();

    const postCall = fetchMock.mock.calls.find(
      ([, init]) => init?.method === 'POST',
    );
    expect((postCall![1] as RequestInit).body as FormData).toBeInstanceOf(
      FormData,
    );
    expect((postCall![1] as RequestInit).body as FormData).not.toBeNull();
    expect(renderMocks.showNotice).toHaveBeenCalledWith(
      'Document vervangen.',
      'success',
    );
  });

  it('saveTemplate toont een serverfout bij niet-ok respons', async () => {
    const file = new File(['inhoud'], 'brief.docx');
    (document.getElementById('template-name') as HTMLInputElement).value =
      'Brief';
    Object.defineProperty(document.getElementById('template-file'), 'files', {
      value: [file],
      configurable: true,
    });

    fetchMock.mockImplementation(async () => {
      return {
        ok: true,
        json: async () => ({ ok: false, error: 'Type ongeldig.' }),
      };
    });

    await tpl.saveTemplate();

    expect(renderMocks.showNotice).toHaveBeenCalledWith(
      'Type ongeldig.',
      'error',
    );
  });

  it('saveTemplate toont een foutmelding bij een netwerkfout', async () => {
    const file = new File(['inhoud'], 'brief.docx');
    (document.getElementById('template-name') as HTMLInputElement).value =
      'Brief';
    Object.defineProperty(document.getElementById('template-file'), 'files', {
      value: [file],
      configurable: true,
    });

    fetchMock.mockRejectedValueOnce(new Error('netwerk'));
    await tpl.saveTemplate();

    expect(renderMocks.showNotice).toHaveBeenCalledWith(
      'Fout bij uploaden.',
      'error',
    );
  });

  it('previewTemplate opent de preview-modal voor een pdf-document', async () => {
    fetchMock = stubFetch(() => okJson({ templates: [DOC], categories: [] }));
    await tpl.loadTemplates();

    tpl.previewTemplate(DOC.id);

    expect(document.getElementById('template-preview-title')?.textContent).toBe(
      'Personeelshandboek',
    );
    expect(
      (document.getElementById('template-preview-frame') as HTMLIFrameElement)
        .src,
    ).toContain('/api/templates.php?id=8&action=view');
    expect(modalMocks.showModal).toHaveBeenCalledWith('template-preview-modal');
  });

  it('previewTemplate doet niets bij onbekend id', async () => {
    await tpl.loadTemplates();
    tpl.previewTemplate(999);
    expect(modalMocks.showModal).not.toHaveBeenCalled();
  });

  it('downloadTemplate downloadt het bestand en meldt succes', async () => {
    fetchMock = stubFetch(() => okJson({ templates: [TPL], categories: [] }));
    await tpl.loadTemplates();

    fetchMock.mockImplementation(async () => ({
      ok: true,
      json: async () => ({}),
      blob: async () => new Blob(['inhoud']),
    }));
    await tpl.downloadTemplate(TPL.id);

    const postCall = fetchMock.mock.calls.find(
      ([, init]) => init?.method === 'POST',
    );
    expect(postCall).toBeDefined();
    expect(JSON.parse((postCall![1] as RequestInit).body as string)).toEqual({
      action: 'download',
      template_id: 7,
    });
    expect(URL.createObjectURL).toHaveBeenCalled();
    expect(HTMLAnchorElement.prototype.click).toHaveBeenCalled();
    expect(renderMocks.showNotice).toHaveBeenCalledWith(
      'Document gedownload.',
      'success',
    );
  });

  it('downloadTemplate toont een foutmelding bij een foutrespons', async () => {
    await tpl.loadTemplates();

    fetchMock.mockImplementation(async () => ({
      ok: false,
      json: async () => ({ error: 'Bestand kwijt.' }),
    }));
    await tpl.downloadTemplate(TPL.id);

    expect(renderMocks.showNotice).toHaveBeenCalledWith(
      'Bestand kwijt.',
      'error',
    );
    expect(HTMLAnchorElement.prototype.click).not.toHaveBeenCalled();
  });

  it('downloadTemplate toont een foutmelding bij een netwerkfout', async () => {
    await tpl.loadTemplates();

    fetchMock.mockRejectedValueOnce(new Error('netwerk'));
    await tpl.downloadTemplate(TPL.id);

    expect(renderMocks.showNotice).toHaveBeenCalledWith(
      'Fout bij downloaden.',
      'error',
    );
  });

  it('downloadTemplate en previewTemplate doen niets bij onbekend id', async () => {
    await tpl.loadTemplates();

    await tpl.downloadTemplate(999);
    tpl.previewTemplate(999);

    expect(renderMocks.showNotice).not.toHaveBeenCalled();
    expect(modalMocks.showModal).not.toHaveBeenCalled();
  });

  it('deleteTemplate verwijdert na bevestiging', async () => {
    confirmMocks.askConfirm.mockResolvedValue(true);
    await tpl.loadTemplates();

    await tpl.deleteTemplate(TPL.id);

    expect(confirmMocks.askConfirm).toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledWith(
      '/kantoor-dashboard/api/templates.php?id=7',
      expect.objectContaining({ method: 'DELETE' }),
    );
  });

  it('deleteTemplate verwijdert niet bij weigeren', async () => {
    confirmMocks.askConfirm.mockResolvedValue(false);
    await tpl.loadTemplates();

    await tpl.deleteTemplate(TPL.id);

    expect(confirmMocks.askConfirm).toHaveBeenCalled();
    expect(
      fetchMock.mock.calls.some(([, init]) => init?.method === 'DELETE'),
    ).toBe(false);
  });

  it('deleteTemplate toont een serverfout bij niet-ok respons', async () => {
    confirmMocks.askConfirm.mockResolvedValue(true);
    await tpl.loadTemplates();

    fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
      if (init?.method === 'DELETE') {
        return {
          ok: true,
          json: async () => ({ ok: false, error: 'In gebruik.' }),
        };
      }
      return {
        ok: true,
        json: async () => ({
          ok: true,
          data: { templates: [TPL], categories: [] },
        }),
      };
    });
    await tpl.deleteTemplate(TPL.id);

    expect(renderMocks.showNotice).toHaveBeenCalledWith('In gebruik.', 'error');
  });

  it('deleteTemplate doet niets bij onbekend id', async () => {
    await tpl.deleteTemplate(999);
    expect(confirmMocks.askConfirm).not.toHaveBeenCalled();
  });

  it('toggleTemplatePin stuurt pin-actie', async () => {
    await tpl.loadTemplates();

    await tpl.toggleTemplatePin(TPL.id, true);

    const postCall = fetchMock.mock.calls.find(
      ([, init]) => init?.method === 'POST',
    );
    expect(postCall).toBeDefined();
    expect(JSON.parse((postCall![1] as RequestInit).body as string)).toEqual({
      action: 'pin',
      template_id: 7,
      pinned: true,
    });
    expect(renderMocks.showNotice).toHaveBeenCalledWith(
      'Als belangrijk gemarkeerd.',
      'success',
    );
  });

  it('toggleTemplatePin toont een foutmelding bij niet-ok respons', async () => {
    await tpl.loadTemplates();

    fetchMock.mockImplementation(async () => ({
      ok: true,
      json: async () => ({ ok: false, error: 'Niet gevonden.' }),
    }));
    await tpl.toggleTemplatePin(TPL.id, true);

    expect(renderMocks.showNotice).toHaveBeenCalledWith(
      'Niet gevonden.',
      'error',
    );
  });

  it('initTemplates start het laden van de sjablonen', async () => {
    tpl.initTemplates();
    await vi.waitFor(() => {
      expect(
        document
          .getElementById('templates-list')
          ?.querySelector('[data-on="delete-template"]'),
      ).not.toBeNull();
    });
  });
});
