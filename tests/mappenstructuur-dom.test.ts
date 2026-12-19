import { beforeEach, describe, expect, it, vi } from 'vitest';

const renderMock = vi.hoisted(() => ({ showNotice: vi.fn() }));
vi.mock('../assets/render.ts', () => ({ showNotice: renderMock.showNotice }));

const zipState = vi.hoisted(() => ({ fail: false }));
vi.mock('jszip', () => ({
  default: class {
    folder() {
      return { folder: () => undefined };
    }
    generateAsync(_opts: unknown, onUpdate?: (m: { percent: number }) => void) {
      if (zipState.fail) return Promise.reject(new Error('zip'));
      onUpdate?.({ percent: 42 });
      return Promise.resolve(new Blob(['x']));
    }
  },
}));

vi.mock('../assets/config.ts', () => ({ API_BASE: '/api' }));

type MappenModule = typeof import('../assets/mappenstructuur.ts');

interface DirHandle {
  name: string;
  getDirectoryHandle(name: string, opts?: { create?: boolean }): Promise<DirHandle>;
}

const TEMPLATES = {
  business: ['{year}/01 - Jaar/J1 - VPB', 'Permanent dossier/P0 - WWFT'],
  private: ['P1 - Privé'],
};

function setupDom(): void {
  document.body.innerHTML = `
    <input id="folder-klantnaam" />
    <input id="folder-klantnummer" />
    <span id="folder-klantnummer-hint"></span>
    <input id="folder-startjaar" type="number" />
    <input id="folder-eindjaar" type="number" />
    <select id="folder-klanttype">
      <option value="business">Zakelijk</option>
      <option value="private">Particulier</option>
    </select>
    <input id="folder-exclude-ib" type="checkbox" />
    <span id="folder-ib-toggle-wrap"></span>
    <button id="folder-pick-btn"></button>
    <button id="folder-zip-btn"></button>
    <button id="folder-generate-btn" disabled></button>
    <div id="folder-browser-hint"></div>
    <div id="folder-root-path"></div>
    <div id="folder-preview" style="display:none">
      <h3>Preview <span id="folder-preview-count"></span></h3>
      <div id="folder-tree"></div>
    </div>
    <div id="folder-result" style="display:none">
      <div id="folder-result-status"></div>
      <div id="folder-result-list"></div>
    </div>
  `;
}

function el(id: string): HTMLInputElement {
  return document.getElementById(id) as HTMLInputElement;
}

function setValue(id: string, value: string): void {
  el(id).value = value;
}

function fire(id: string, type: 'input' | 'change'): void {
  document.getElementById(id)!.dispatchEvent(new Event(type, { bubbles: true }));
}

function setRange(start: number, end: number): void {
  setValue('folder-startjaar', String(start));
  setValue('folder-eindjaar', String(end));
  fire('folder-startjaar', 'input');
}

function makeDir(): DirHandle {
  return {
    name: 'dir',
    getDirectoryHandle: vi.fn(async () => makeDir()),
  };
}

function enableFsa(result: DirHandle | (() => Promise<DirHandle>)): ReturnType<typeof vi.fn> {
  const fn = vi.fn(async () => (typeof result === 'function' ? result() : result));
  (window as unknown as { showDirectoryPicker: unknown }).showDirectoryPicker = fn;
  return fn;
}

function mockFetch(handler: (url: string) => unknown): ReturnType<typeof vi.fn> {
  const fn = vi.fn((url: string) => Promise.resolve(handler(url)));
  vi.stubGlobal('fetch', fn);
  return fn;
}

function templatesFetch(data: unknown): ReturnType<typeof vi.fn> {
  return mockFetch((url: string) => {
    if (url.includes('folder-settings.php')) {
      return { ok: true, json: async () => ({ ok: true, data: { business: 'Ondernemingen', private: 'Particulieren' } }) };
    }
    return { ok: true, json: async () => ({ ok: true, data }) };
  });
}

const flush = (): Promise<void> => new Promise(resolve => setTimeout(resolve, 0));

async function loadModule(): Promise<MappenModule> {
  vi.resetModules();
  return import('../assets/mappenstructuur.ts');
}

function countFor(mod: MappenModule, templates: string[], profile = 'business'): number {
  const paths = mod.expandFolderPaths(templates, 2026, 2026, false);
  void profile;
  return mod.countFolderNodes(mod.buildFolderTree(paths));
}

beforeEach(() => {
  renderMock.showNotice.mockReset();
  zipState.fail = false;
  setupDom();
  delete (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker;
  (URL as unknown as { createObjectURL: unknown }).createObjectURL = vi.fn(() => 'blob:x');
  (URL as unknown as { revokeObjectURL: unknown }).revokeObjectURL = vi.fn();
  vi.useRealTimers();
});

describe('initMappenstructuur — laden en preview', () => {
  it('laadt de templates en toont telling en boom', async () => {
    const mod = await loadModule();
    templatesFetch(TEMPLATES);
    setValue('folder-klantnaam', 'Acme');

    mod.initMappenstructuur();
    await flush();
    setRange(2026, 2026);

    expect(document.getElementById('folder-preview')!.style.display).toBe('block');
    expect(document.getElementById('folder-preview-count')!.textContent).toBe(
      `(${countFor(mod, TEMPLATES.business)} mappen)`
    );
    expect(document.getElementById('folder-tree')!.innerHTML).toContain('J1 - VPB');
  });

  it('verbergt de preview bij lege templates en meldt geen fout', async () => {
    const mod = await loadModule();
    templatesFetch({ business: [], private: [] });
    setValue('folder-klantnaam', 'Acme');

    mod.initMappenstructuur();
    await flush();

    expect(document.getElementById('folder-preview')!.style.display).toBe('none');
    expect(renderMock.showNotice).not.toHaveBeenCalled();
  });

  it('meldt een fout als de templates niet laden', async () => {
    const mod = await loadModule();
    mockFetch(() => {
      throw new Error('offline');
    });

    mod.initMappenstructuur();
    await flush();

    expect(renderMock.showNotice).toHaveBeenCalledWith('Templates konden niet geladen worden.', 'error');
  });

  it('werkt de preview bij via klantnaam- en klanttypewijziging', async () => {
    const mod = await loadModule();
    templatesFetch(TEMPLATES);
    setValue('folder-klantnaam', 'Acme');
    mod.initMappenstructuur();
    await flush();

    setValue('folder-klantnaam', 'Anders');
    fire('folder-klantnaam', 'input');
    expect(document.getElementById('folder-tree')!.innerHTML).toContain('Anders');

    el('folder-klanttype').value = 'private';
    fire('folder-klanttype', 'input');
    expect(document.getElementById('folder-tree')!.innerHTML).toContain('Privé');
  });

  it('sorteert boom-items natuurlijk op nummer', async () => {
    const mod = await loadModule();
    templatesFetch({ business: ['{year}/2 - B', '{year}/10 - A'], private: [] });
    setValue('folder-klantnaam', 'Acme');
    mod.initMappenstructuur();
    await flush();
    setRange(2026, 2026);

    const html = document.getElementById('folder-tree')!.innerHTML;
    expect(html.indexOf('2 - B')).toBeLessThan(html.indexOf('10 - A'));
  });

  it('escaped mapnamen met speciale tekens', async () => {
    const mod = await loadModule();
    templatesFetch({ business: ['{year}/<b>&"x'], private: [] });
    setValue('folder-klantnaam', 'Acme');
    mod.initMappenstructuur();
    await flush();
    setRange(2026, 2026);

    const tree = document.getElementById('folder-tree')!;
    expect(tree.textContent).toContain('<b>&"x');
    expect(tree.innerHTML).not.toContain('<b>&"x');
    expect(tree.innerHTML).toContain('&lt;b&gt;');
  });
});

describe('IB-dossier uitsluiten', () => {
  it('verbergt de IB-toggle voor particulieren en toont hem voor zakelijk', async () => {
    const mod = await loadModule();
    templatesFetch(TEMPLATES);
    mod.initMappenstructuur();
    await flush();

    expect(document.getElementById('folder-ib-toggle-wrap')!.style.display).toBe('flex');

    el('folder-exclude-ib').checked = true;
    fire('folder-exclude-ib', 'change');

    el('folder-klanttype').value = 'private';
    fire('folder-klanttype', 'change');
    expect(document.getElementById('folder-ib-toggle-wrap')!.style.display).toBe('none');
    expect(el('folder-exclude-ib').checked).toBe(false);
  });

  it('hernummert stappen 03 en 04 na het uitsluiten van het IB-dossier', async () => {
    const mod = await loadModule();
    const result = mod.expandFolderPaths(
      ['02 - IB-dossier/I1 - IB man', '03 - Aantekeningen', '04 - Overig'],
      2026,
      2026,
      true
    );
    expect(result).toEqual(['02 - Aantekeningen', '03 - Overig']);
  });
});

describe('checkClientNumber', () => {
  it('doet niets bij een leeg nummer', async () => {
    const mod = await loadModule();
    const fetchFn = templatesFetch(TEMPLATES);
    mod.initMappenstructuur();
    await flush();
    fetchFn.mockClear();

    setValue('folder-klantnummer', '');
    fire('folder-klantnummer', 'input');
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('toont een waarschuwing als het nummer bestaat', async () => {
    vi.useFakeTimers();
    const mod = await loadModule();
    mockFetch((url: string) =>
      url.includes('check-client-number')
        ? { ok: true, json: async () => ({ ok: true, data: { exists: true, name: 'Bestaand BV' } }) }
        : url.includes('folder-settings.php')
          ? { ok: true, json: async () => ({ ok: true, data: { business: 'Ondernemingen', private: 'Particulieren' } }) }
          : { ok: true, json: async () => ({ ok: true, data: TEMPLATES }) }
    );
    mod.initMappenstructuur();
    await vi.advanceTimersByTimeAsync(0);

    setValue('folder-klantnummer', '123');
    fire('folder-klantnummer', 'input');
    await vi.advanceTimersByTimeAsync(400);

    const hint = document.getElementById('folder-klantnummer-hint')!;
    expect(hint.textContent).toContain('Bestaand BV');
    expect(hint.className).toContain('warning');
  });

  it('toont een succesmelding als het nummer vrij is', async () => {
    vi.useFakeTimers();
    const mod = await loadModule();
    mockFetch((url: string) =>
      url.includes('check-client-number')
        ? { ok: true, json: async () => ({ ok: true, data: { exists: false } }) }
        : url.includes('folder-settings.php')
          ? { ok: true, json: async () => ({ ok: true, data: { business: 'Ondernemingen', private: 'Particulieren' } }) }
          : { ok: true, json: async () => ({ ok: true, data: TEMPLATES }) }
    );
    mod.initMappenstructuur();
    await vi.advanceTimersByTimeAsync(0);

    setValue('folder-klantnummer', '456');
    fire('folder-klantnummer', 'input');
    await vi.advanceTimersByTimeAsync(400);

    const hint = document.getElementById('folder-klantnummer-hint')!;
    expect(hint.textContent).toContain('beschikbaar');
    expect(hint.className).toContain('success');
  });

  it('wist de hint als de controle faalt', async () => {
    vi.useFakeTimers();
    const mod = await loadModule();
    mockFetch((url: string) => {
      if (url.includes('check-client-number')) throw new Error('netwerk');
      if (url.includes('folder-settings.php')) return { ok: true, json: async () => ({ ok: true, data: { business: 'Ondernemingen', private: 'Particulieren' } }) };
      return { ok: true, json: async () => ({ ok: true, data: TEMPLATES }) };
    });
    mod.initMappenstructuur();
    await vi.advanceTimersByTimeAsync(0);

    const hint = document.getElementById('folder-klantnummer-hint')!;
    hint.textContent = 'oud';
    setValue('folder-klantnummer', '789');
    fire('folder-klantnummer', 'input');
    await vi.advanceTimersByTimeAsync(400);

    expect(hint.textContent).toBe('');
  });
});

describe('pickDirectory', () => {
  it('meldt een fout als de browser geen mapaanmaak ondersteunt', async () => {
    const mod = await loadModule();
    mod.handleFolderPick();
    expect(renderMock.showNotice).toHaveBeenCalledWith(
      'Je browser ondersteunt geen directe mapaanmaak. Download als ZIP of wissel naar Chrome of Edge.',
      'error'
    );
  });

  it('negeert een afgebroken keuze', async () => {
    const mod = await loadModule();
    templatesFetch(TEMPLATES);
    (window as unknown as { showDirectoryPicker: unknown }).showDirectoryPicker = vi
      .fn()
      .mockRejectedValue(new DOMException('afgebroken', 'AbortError'));
    mod.initMappenstructuur();
    mod.handleFolderPick();
    await flush();
    expect(renderMock.showNotice).not.toHaveBeenCalled();
  });

  it('meldt een fout bij een andere keuzefout', async () => {
    const mod = await loadModule();
    templatesFetch(TEMPLATES);
    (window as unknown as { showDirectoryPicker: unknown }).showDirectoryPicker = vi
      .fn()
      .mockRejectedValue(new Error('geen toegang'));
    mod.initMappenstructuur();
    mod.handleFolderPick();
    await flush();
    expect(renderMock.showNotice).toHaveBeenCalledWith('Map kon niet geselecteerd worden.', 'error');
  });

  it('toont het pad en activeert de genereerknop bij succes', async () => {
    const mod = await loadModule();
    mockFetch((url: string) => {
      if (url.includes('folder-settings.php')) return { ok: true, json: async () => ({ ok: true, data: { business: 'Ondernemingen', private: 'Particulieren' } }) };
      if (url.includes('check-client-number.php')) return { ok: true, json: async () => ({ ok: true, data: { exists: false } }) };
      return { ok: true, json: async () => ({ ok: true, data: TEMPLATES }) };
    });
    enableFsa({ ...makeDir(), name: 'Klanten' });
    mod.initMappenstructuur();
    await flush();

    mod.handleFolderPick();
    await flush();
    await flush();

    expect(document.getElementById('folder-root-path')!.textContent).toContain('Klanten');
    expect(el('folder-generate-btn').disabled).toBe(false);
  });
});

describe('downloadZip', () => {
  it('vraagt om een klantnaam', async () => {
    const mod = await loadModule();
    templatesFetch(TEMPLATES);
    mod.initMappenstructuur();
    await flush();
    mod.handleFolderZip();
    await flush();
    expect(renderMock.showNotice).toHaveBeenCalledWith('Vul een klantnaam in.', 'error');
  });

  it('meldt dat er geen mappen zijn', async () => {
    const mod = await loadModule();
    templatesFetch({ business: [], private: [] });
    setValue('folder-klantnaam', 'Acme');
    mod.initMappenstructuur();
    await flush();
    mod.handleFolderZip();
    await flush();
    expect(renderMock.showNotice).toHaveBeenCalledWith('Geen mappen om te downloaden.', 'error');
  });

  it('downloadt een ZIP en toont het aantal mappen', async () => {
    const mod = await loadModule();
    templatesFetch(TEMPLATES);
    setValue('folder-klantnaam', 'Acme');
    mod.initMappenstructuur();
    await flush();
    setRange(2026, 2026);

    mod.handleFolderZip();
    await flush();

    const expected = countFor(mod, TEMPLATES.business);
    const status = document.getElementById('folder-result-status')!;
    expect(status.innerHTML).toContain(`${expected} mappen gedownload`);
    expect(URL.createObjectURL).toHaveBeenCalled();
  });

  it('meldt een fout als de ZIP-bouw faalt', async () => {
    const mod = await loadModule();
    templatesFetch(TEMPLATES);
    setValue('folder-klantnaam', 'Acme');
    mod.initMappenstructuur();
    await flush();

    zipState.fail = true;
    mod.handleFolderZip();
    await flush();

    expect(renderMock.showNotice).toHaveBeenCalledWith('Fout bij het maken van het ZIP-bestand.', 'error');
  });
});

describe('handleFolderGenerate', () => {
  it('vraagt eerst om een map', async () => {
    const mod = await loadModule();
    await mod.handleFolderGenerate();
    expect(renderMock.showNotice).toHaveBeenCalledWith('Kies eerst een map.', 'error');
  });

  it('vraagt om een klantnaam', async () => {
    const mod = await loadModule();
    templatesFetch(TEMPLATES);
    enableFsa(makeDir());
    mod.initMappenstructuur();
    await flush();
    mod.handleFolderPick();
    await flush();
    await mod.handleFolderGenerate();
    expect(renderMock.showNotice).toHaveBeenCalledWith('Vul een klantnaam in.', 'error');
  });

  it('meldt dat er geen mappen zijn', async () => {
    const mod = await loadModule();
    templatesFetch({ business: [], private: [] });
    enableFsa(makeDir());
    setValue('folder-klantnaam', 'Acme');
    mod.initMappenstructuur();
    await flush();
    mod.handleFolderPick();
    await flush();
    await mod.handleFolderGenerate();
    expect(renderMock.showNotice).toHaveBeenCalledWith('Geen mappen om aan te maken.', 'error');
  });

  it('meldt een fout als de klantmap niet aangemaakt kan worden', async () => {
    const mod = await loadModule();
    templatesFetch(TEMPLATES);
    const root = makeDir();
    root.getDirectoryHandle = vi.fn(async () => {
      throw new Error('geen rechten');
    });
    enableFsa(root);
    setValue('folder-klantnaam', 'Acme');
    mod.initMappenstructuur();
    await flush();
    mod.handleFolderPick();
    await flush();
    await mod.handleFolderGenerate();

    const status = document.getElementById('folder-result-status')!;
    expect(status.innerHTML).toContain('mislukt');
    expect(document.getElementById('folder-result-list')!.innerHTML).toContain('Kon doelmap');
  });

  it('maakt alle mappen aan en telt ze', async () => {
    const mod = await loadModule();
    templatesFetch(TEMPLATES);
    enableFsa(makeDir());
    setValue('folder-klantnaam', 'Acme');
    mod.initMappenstructuur();
    await flush();
    setRange(2026, 2026);
    mod.handleFolderPick();
    await flush();

    await mod.handleFolderGenerate();

    const expected = countFor(mod, TEMPLATES.business);
    const status = document.getElementById('folder-result-status')!;
    expect(status.innerHTML).toContain(`${expected} mappen succesvol aangemaakt`);
  });

  it('rapporteert gededupliceerde fouten bij een mislukte submap', async () => {
    const mod = await loadModule();
    templatesFetch(TEMPLATES);
    const dirHandle: DirHandle = {
      name: 'dir',
      getDirectoryHandle: vi.fn(async (name: string) => {
        if (name === '01 - Jaar') throw new Error('geblokkeerd');
        return dirHandle;
      }),
    };
    const root = makeDir();
    root.getDirectoryHandle = vi.fn(async () => dirHandle);
    enableFsa(root);
    setValue('folder-klantnaam', 'Acme');
    mod.initMappenstructuur();
    await flush();
    setRange(2026, 2026);
    mod.handleFolderPick();
    await flush();

    await mod.handleFolderGenerate();

    const status = document.getElementById('folder-result-status')!;
    expect(status.innerHTML).toContain('1 mislukt');
    expect(document.getElementById('folder-result-list')!.innerHTML).toContain('01 - Jaar');
  });
});