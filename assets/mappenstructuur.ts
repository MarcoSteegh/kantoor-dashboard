import JSZip from 'jszip';
import { API_BASE } from './config.ts';
import { showNotice } from './render.ts';

interface FolderTemplates {
  business: string[];
  private: string[];
}

interface FolderNode {
  [name: string]: FolderNode;
}

let templates: FolderTemplates | null = null;
let rootDirHandle: FileSystemDirectoryHandle | null = null;
let clientCheckTimer: ReturnType<typeof setTimeout> | null = null;
let fsaSupported = false;

const FOLDER_SETTINGS_KEY = 'folderSubdirSettings';

interface FolderSubdirSettings {
  business: string;
  private: string;
}

function loadFolderSubdirSettings(): FolderSubdirSettings {
  try {
    const raw = localStorage.getItem(FOLDER_SETTINGS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        return {
          business: (parsed.business || 'Ondernemingen').trim() || 'Ondernemingen',
          private: (parsed.private || 'Particulieren').trim() || 'Particulieren',
        };
      }
    }
  } catch { /* ignore */ }
  return { business: 'Ondernemingen', private: 'Particulieren' };
}

function saveFolderSubdirSettings(settings: FolderSubdirSettings): void {
  try {
    localStorage.setItem(FOLDER_SETTINGS_KEY, JSON.stringify(settings));
  } catch { /* ignore */ }
}

export function getFolderSubdir(type: string): string {
  const settings = loadFolderSubdirSettings();
  return type === 'business' ? settings.business : settings.private;
}

export function populateFolderSettings(): void {
  const settings = loadFolderSubdirSettings();
  const businessEl = document.getElementById('settings-folder-business-subdir') as HTMLInputElement;
  const privateEl = document.getElementById('settings-folder-private-subdir') as HTMLInputElement;
  if (businessEl) businessEl.value = settings.business;
  if (privateEl) privateEl.value = settings.private;
}

export function saveFolderSettings(): void {
  const businessEl = document.getElementById('settings-folder-business-subdir') as HTMLInputElement;
  const privateEl = document.getElementById('settings-folder-private-subdir') as HTMLInputElement;
  const settings: FolderSubdirSettings = {
    business: (businessEl?.value || 'Ondernemingen').trim() || 'Ondernemingen',
    private: (privateEl?.value || 'Particulieren').trim() || 'Particulieren',
  };
  saveFolderSubdirSettings(settings);
  const statusEl = document.getElementById('settings-folder-status');
  if (statusEl) {
    statusEl.textContent = 'Instellingen opgeslagen.';
    statusEl.style.display = 'block';
    setTimeout(() => { statusEl.style.display = 'none'; }, 2000);
  }
  showNotice('Mappenstructuur-instellingen opgeslagen.', 'success');
}

export function initMappenstructuur(): void {
  fsaSupported = 'showDirectoryPicker' in window;

  const now = new Date().getFullYear();
  const startEl = document.getElementById('folder-startjaar') as HTMLInputElement;
  const endEl = document.getElementById('folder-eindjaar') as HTMLInputElement;
  if (startEl) startEl.value = String(now);
  if (endEl) endEl.value = String(now + 1);

  const fields = ['folder-klantnaam', 'folder-klantnummer', 'folder-startjaar', 'folder-eindjaar', 'folder-klanttype'];
  for (const id of fields) {
    const el = document.getElementById(id);
    if (el) el.addEventListener('input', () => updatePreview());
  }

  const typeEl = document.getElementById('folder-klanttype') as HTMLSelectElement;
  if (typeEl) typeEl.addEventListener('change', () => toggleIBCheckbox());

  const ibCheckbox = document.getElementById('folder-exclude-ib') as HTMLInputElement;
  if (ibCheckbox) ibCheckbox.addEventListener('change', () => updatePreview());

  const numEl = document.getElementById('folder-klantnummer') as HTMLInputElement;
  if (numEl) numEl.addEventListener('input', () => checkClientNumber());

  toggleIBCheckbox();
  updateActionButtons();
  void loadTemplates();
}

function updateActionButtons(): void {
  const fsaBtn = document.getElementById('folder-pick-btn');
  const zipBtn = document.getElementById('folder-zip-btn');
  const hint = document.getElementById('folder-browser-hint');

  if (fsaBtn) fsaBtn.style.display = fsaSupported ? '' : 'none';
  if (zipBtn) zipBtn.style.display = fsaSupported ? 'none' : '';
  if (hint) {
    hint.textContent = fsaSupported
      ? 'Directe mapaanmaak op je computer (Chrome/Edge/Opera/Brave).'
      : 'Je browser ondersteunt geen directe mapaanmaak. Download als ZIP-bestand of wissel naar Chrome of Edge.';
  }
}

function toggleIBCheckbox(): void {
  const typeEl = document.getElementById('folder-klanttype') as HTMLSelectElement;
  const wrap = document.getElementById('folder-ib-toggle-wrap');
  const checkbox = document.getElementById('folder-exclude-ib') as HTMLInputElement;
  const isBusiness = typeEl?.value === 'business';
  if (wrap) wrap.style.display = isBusiness ? 'flex' : 'none';
  if (checkbox && !isBusiness) checkbox.checked = false;
}

async function loadTemplates(): Promise<void> {
  try {
    const res = await fetch(`${API_BASE}/api/folder-templates.php`);
    const json = await res.json();
    if (json.ok && json.data) {
      templates = json.data as FolderTemplates;
      updatePreview();
    }
  } catch {
    showNotice('Templates konden niet geladen worden.', 'error');
  }
}

function checkClientNumber(): void {
  if (clientCheckTimer) clearTimeout(clientCheckTimer);

  const numEl = document.getElementById('folder-klantnummer') as HTMLInputElement;
  const hintEl = document.getElementById('folder-klantnummer-hint');
  const num = numEl?.value.trim() || '';

  if (hintEl) hintEl.textContent = '';
  if (!numEl || !hintEl) return;
  if (num === '') { numEl.setCustomValidity(''); return; }

  clientCheckTimer = setTimeout(async () => {
    try {
      const res = await fetch(`${API_BASE}/api/check-client-number.php?client_number=${encodeURIComponent(num)}`);
      const json = await res.json();
      if (json.ok && json.data?.exists) {
        hintEl.textContent = `⚠ Nummer bestaat al: ${json.data.name}`;
        hintEl.className = 'field-hint warning';
        return;
      }

      // 2. Client-side directory-check (als een root-map is gekozen)
      if (rootDirHandle) {
        const typeEl = document.getElementById('folder-klanttype') as HTMLSelectElement;
        const clientType = typeEl?.value || 'business';
        const subdirName = getFolderSubdir(clientType);
        try {
          const subdir = await rootDirHandle.getDirectoryHandle(subdirName);
          const matches: string[] = [];
          for await (const [entryName] of subdir.entries()) {
            if (entryName.includes(num)) {
              matches.push(entryName);
            }
          }
          if (matches.length > 0) {
            hintEl.textContent = `⚠ Map bestaat al in "${subdirName}": ${matches[0]}`;
            hintEl.className = 'field-hint warning';
            return;
          }
        } catch {
          // Submap bestaat niet (nog) - geen waarschuwing
        }
      }

      hintEl.textContent = '✓ Nummer is beschikbaar';
      hintEl.className = 'field-hint success';
    } catch {
      hintEl.textContent = '';
    }
  }, 400);
}

export function handleFolderPick(): void {
  void pickDirectory();
}

async function pickDirectory(): Promise<void> {
  if (!fsaSupported) {
    showNotice('Je browser ondersteunt geen directe mapaanmaak. Download als ZIP of wissel naar Chrome of Edge.', 'error');
    return;
  }

  try {
    rootDirHandle = await (
      window as unknown as {
        showDirectoryPicker(opts: { mode: 'read' | 'readwrite' }): Promise<FileSystemDirectoryHandle>;
      }
    ).showDirectoryPicker({ mode: 'readwrite' });
  } catch (e) {
    if ((e as DOMException).name === 'AbortError') return;
    showNotice('Map kon niet geselecteerd worden.', 'error');
    return;
  }

  const dirName = rootDirHandle?.name ?? '';
  const pathEl = document.getElementById('folder-root-path');
  if (pathEl) pathEl.textContent = `📁 ${dirName}`;
  updatePreview();
  const genBtn = document.getElementById('folder-generate-btn') as HTMLButtonElement;
  if (genBtn) genBtn.disabled = false;
}

export function handleFolderZip(): void {
  void downloadZip();
}

async function downloadZip(): Promise<void> {
  const klantnaam = (document.getElementById('folder-klantnaam') as HTMLInputElement)?.value.trim();
  if (!klantnaam) {
    showNotice('Vul een klantnaam in.', 'error');
    return;
  }

  const paths = getExpandedPaths();
  if (paths.length === 0) {
    showNotice('Geen mappen om te downloaden.', 'error');
    return;
  }

  const genBtn = document.getElementById('folder-zip-btn') as HTMLButtonElement;
  if (genBtn) genBtn.disabled = true;

  const folderCount = countFolderNodes(buildFolderTree(paths));
  const resultEl = document.getElementById('folder-result');
  const statusEl = document.getElementById('folder-result-status');
  if (resultEl) resultEl.style.display = 'block';
  if (statusEl) statusEl.textContent = 'ZIP-bestand wordt gemaakt...';

  try {
    const zip = new JSZip();
    const folderName = buildFolderName();
    const root = zip.folder(folderName);
    if (!root) throw new Error('Kon ZIP-map niet aanmaken');

    for (const path of paths) {
      root.folder(path);
    }

    const blob = await zip.generateAsync({ type: 'blob' }, (meta) => {
      if (statusEl) statusEl.textContent = 'ZIP: ' + meta.percent.toFixed(0) + '% gereed...';
    });

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${folderName}.zip`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    // Niet direct intrekken: sommige browsers breken de download dan af.
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);

    if (statusEl) statusEl.innerHTML = `<span class="text-success">${Number(folderCount)} mappen gedownload als ZIP!</span>`;
  } catch (e) {
    showNotice('Fout bij het maken van het ZIP-bestand.', 'error');
  } finally {
    if (genBtn) genBtn.disabled = false;
  }
}

export function expandFolderPaths(
  templatePaths: string[],
  start: number,
  end: number,
  excludeIB: boolean
): string[] {
  const paths: string[] = [];
  const seen = new Set<string>();
  const addPath = (path: string): void => {
    if (seen.has(path)) return;
    seen.add(path);
    paths.push(path);
  };

  for (const raw of templatePaths) {
    if (raw.includes('{year}')) {
      for (let year = start; year <= end; year++) {
        addPath(raw.replace(/\{year\}/g, String(year)));
      }
    } else {
      addPath(raw);
    }
  }

  if (!excludeIB) return paths;

  const IB_PATTERN = /02 - IB-dossier/;
  const filtered = paths.filter(p => !IB_PATTERN.test(p));

  const renumbered = filtered.map(p => {
    const parts = p.split('/');
    for (let i = 0; i < parts.length; i++) {
      if (/^03 - /.test(parts[i])) {
        parts[i] = parts[i].replace(/^03 - /, '02 - ');
      } else if (/^04 - /.test(parts[i])) {
        parts[i] = parts[i].replace(/^04 - /, '03 - ');
      }
    }
    return parts.join('/');
  });

  return renumbered;
}

function getExpandedPaths(): string[] {
  if (!templates) return [];

  const profile = (document.getElementById('folder-klanttype') as HTMLSelectElement)?.value || 'business';
  const start = parseInt((document.getElementById('folder-startjaar') as HTMLInputElement)?.value || '0', 10);
  const end = parseInt((document.getElementById('folder-eindjaar') as HTMLInputElement)?.value || '0', 10);
  const excludeIB = (document.getElementById('folder-exclude-ib') as HTMLInputElement)?.checked || false;

  const templatePaths = templates[profile as keyof FolderTemplates] || [];
  return expandFolderPaths(templatePaths, start, end, excludeIB);
}

function buildFolderName(): string {
  const name = (document.getElementById('folder-klantnaam') as HTMLInputElement)?.value.trim() || 'Klant';
  const num = (document.getElementById('folder-klantnummer') as HTMLInputElement)?.value.trim();
  const safe = name.replace(/[<>:"/\\|?*]/g, '').trim().replace(/[. ]+$/, '');
  if (!num) return safe;
  const safeNum = num.replace(/[<>:"/\\|?*]/g, '').trim();
  return `${safeNum} ${safe}`;
}

function updatePreview(): void {
  const paths = getExpandedPaths();
  const previewEl = document.getElementById('folder-preview');
  const treeEl = document.getElementById('folder-tree');
  const countEl = document.getElementById('folder-preview-count');

  if (!previewEl || !treeEl) return;

  if (paths.length === 0) {
    previewEl.style.display = 'none';
    return;
  }

  previewEl.style.display = 'block';

  const folderName = buildFolderName();
  const structure = buildFolderTree(paths);
  if (countEl) countEl.textContent = `(${countFolderNodes(structure)} mappen)`;

  treeEl.innerHTML = buildTreeHTML(folderName, structure);
}

export function buildFolderTree(paths: string[]): FolderNode {
  const structure: FolderNode = {};
  for (const p of paths) {
    const parts = p.split('/');
    let current = structure;
    for (const part of parts) {
      if (!current[part]) current[part] = {};
      current = current[part];
    }
  }
  return structure;
}

export function countFolderNodes(structure: FolderNode): number {
  let count = 1;
  for (const key of Object.keys(structure)) {
    count += countFolderNodes(structure[key]);
  }
  return count;
}

function buildTreeHTML(rootName: string, structure: FolderNode): string {
  let html = `<div class="tree-item tree-root">📁 ${escapeHTML(rootName)}</div>`;
  html += renderTree(structure, 1);
  return html;
}

function renderTree(obj: FolderNode, depth: number): string {
  let html = '';
  const entries = Object.keys(obj).sort(naturalCompare);
  for (const key of entries) {
    const hasChildren = Object.keys(obj[key]).length > 0;
    const icon = hasChildren ? '📂' : '📁';
    const indent = depth * 18;
    html += `<div class="tree-item" style="padding-left:${indent}px">${icon} ${escapeHTML(key)}</div>`;
    html += renderTree(obj[key], depth + 1);
  }
  return html;
}

function naturalCompare(a: string, b: string): number {
  const ax = /(\d+)/.exec(a);
  const bx = /(\d+)/.exec(b);
  if (ax && bx) {
    const numCmp = parseInt(ax[1]) - parseInt(bx[1]);
    if (numCmp !== 0) return numCmp;
  }
  return a.localeCompare(b, 'nl');
}

export async function handleFolderGenerate(): Promise<void> {
  if (!rootDirHandle || !templates) {
    showNotice('Kies eerst een map.', 'error');
    return;
  }

  const klantnaam = (document.getElementById('folder-klantnaam') as HTMLInputElement)?.value.trim();
  if (!klantnaam) {
    showNotice('Vul een klantnaam in.', 'error');
    return;
  }

  const paths = getExpandedPaths();
  if (paths.length === 0) {
    showNotice('Geen mappen om aan te maken.', 'error');
    return;
  }

  const resultEl = document.getElementById('folder-result');
  const statusEl = document.getElementById('folder-result-status');
  const listEl = document.getElementById('folder-result-list');
  if (resultEl) resultEl.style.display = 'block';
  if (statusEl) statusEl.textContent = 'Bezig met aanmaken...';
  if (listEl) listEl.innerHTML = '';

  const genBtn = document.getElementById('folder-generate-btn') as HTMLButtonElement;
  if (genBtn) genBtn.disabled = true;

  const folderName = buildFolderName();
  const folderCount = countFolderNodes(buildFolderTree(paths));
  const createdFolders = new Set<string>();
  const errors = new Set<string>();

  try {
    let dirHandle: FileSystemDirectoryHandle;
    try {
      dirHandle = await rootDirHandle.getDirectoryHandle(folderName, { create: true });
    } catch {
      errors.add(`Kon map "${folderName}" niet aanmaken.`);
      showResults(0, errors);
      return;
    }
    createdFolders.add(folderName);

    for (let i = 0; i < paths.length; i++) {
      const parts = paths[i].split('/');
      let current = dirHandle;
      let builtPath = folderName;

      for (const part of parts) {
        try {
          current = await current.getDirectoryHandle(part, { create: true });
          builtPath += '/' + part;
          createdFolders.add(builtPath);
        } catch {
          errors.add(builtPath + '/' + part);
        }
      }

      if (statusEl) statusEl.textContent = `${createdFolders.size}/${folderCount} mappen aangemaakt...`;
    }

    showResults(createdFolders.size, errors);
  } catch (e) {
    showNotice('Fout bij het aanmaken van mappen.', 'error');
  } finally {
    if (genBtn) genBtn.disabled = false;
  }
}

function showResults(created: number, errors: Set<string>): void {
  const statusEl = document.getElementById('folder-result-status');
  const listEl = document.getElementById('folder-result-list');

  if (statusEl) {
    if (errors.size === 0) {
      statusEl.innerHTML = `<span class="text-success">${Number(created)} mappen succesvol aangemaakt!</span>`;
    } else {
      statusEl.innerHTML = `<span class="text-warning">${Number(created)} aangemaakt, ${Number(errors.size)} mislukt.</span>`;
    }
  }

  if (listEl) {
    let html = '';
    for (const path of errors) {
      html += `<div class="folder-result-item error">✗ ${escapeHTML(path)}</div>`;
    }
    listEl.innerHTML = html;
  }
}

function escapeHTML(str: string): string {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
