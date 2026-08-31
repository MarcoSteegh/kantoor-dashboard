import { API_BASE } from './config.ts';
import { showModal, hideModal, clearModalGuard } from './modal.ts';
import { showNotice } from './render.ts';
import { escapeText, formatDateNL } from './utils.ts';
import { askConfirm } from './confirm.ts';

interface Template {
  id: number;
  name: string;
  category: string;
  type: 'template' | 'document';
  file_type: string;
  variables: string[];
  is_pinned: boolean;
  updated_at: string | null;
  uploaded_by: number;
  created_at: string;
}

let templates: Template[] = [];
let categories: string[] = [];
let editingTemplateId: number | null = null;

const CATEGORY_LABELS: Record<string, string> = {
  accountancy: 'Accountancy',
  fiscaal: 'Fiscaal',
  juridisch: 'Juridisch',
  overig: 'Overig',
};

const TYPE_LABELS: Record<string, string> = {
  template: 'Sjabloon',
  document: 'Vast document',
};

function templateIcon(t: Template): string {
  if (t.type === 'document') return '📄';
  return t.file_type === 'docx' ? '📝' : '📊';
}

function typeLabel(t: Template): string {
  return TYPE_LABELS[t.type] || 'Sjabloon';
}

export async function loadTemplates(): Promise<void> {
  try {
    const res = await fetch(`${API_BASE}/api/templates.php`, {
      headers: { 'Accept': 'application/json' },
    });
    const json = await res.json();
    if (json.ok && json.data) {
      templates = json.data.templates || [];
      categories = json.data.categories || [];
    }
  } catch {
    showNotice('Fout bij ophalen sjablonen', 'error');
  }
  renderTemplatesList();
  updateCategoryFilter();
}

/** Client-side zoeken en filteren; vereist dat de volle set al geladen is. */
export function applyTemplatesFilters(): void {
  renderTemplatesList();
  updateCategoryFilter();
}

function updateCategoryFilter(): void {
  const select = document.getElementById('templates-category-filter') as HTMLSelectElement;
  if (!select) return;
  const current = select.value;
  select.innerHTML = '<option value="">Alle categorieën</option>';
  for (const cat of categories) {
    const opt = document.createElement('option');
    opt.value = cat;
    opt.textContent = CATEGORY_LABELS[cat] || cat;
    if (cat === current) opt.selected = true;
    select.appendChild(opt);
  }
}

function renderTemplatesList(): void {
  const container = document.getElementById('templates-list');
  if (!container) return;

  const search = (document.getElementById('templates-search') as HTMLInputElement)?.value || '';
  const category = (document.getElementById('templates-category-filter') as HTMLSelectElement)?.value || '';
  const type = (document.getElementById('templates-type-filter') as HTMLSelectElement)?.value || '';

  const query = search.trim().toLowerCase();
  const filtered = templates.filter((t) => {
    if (query && !t.name.toLowerCase().includes(query)) return false;
    if (category && t.category !== category) return false;
    if (type && t.type !== type) return false;
    return true;
  });

  if (filtered.length === 0) {
    const emptyMsg = type === 'document'
      ? 'Geen vaste documenten gevonden.'
      : type === 'template'
        ? 'Geen sjablonen gevonden.'
        : 'Geen sjablonen of documenten gevonden.';
    container.innerHTML = `<div class="empty-state" style="padding:var(--space-xl);text-align:center;color:var(--muted)">
      <p>${emptyMsg}</p>
      <p style="font-size:var(--font-sm)">Klik op "+ Sjabloon uploaden" om toe te voegen.</p>
    </div>`;
    return;
  }

  let html = '<div class="templates-grid">';
  for (const t of filtered) {
    const icon = templateIcon(t);
    const catLabel = CATEGORY_LABELS[t.category] || t.category;
    const vars = t.type === 'template' && t.variables.length > 0
      ? `<div class="template-vars">${t.variables.length} variabel(en) gedetecteerd</div>`
      : '';
    const updated = t.updated_at ? formatDateNL(t.updated_at.split(' ')[0]) : '';
    const updatedText = updated !== '' ? ` · bijgewerkt ${updated}` : '';
    const pinBtn = `<button class="template-pin${t.is_pinned ? ' active' : ''}" data-on="toggle-template-pin" data-id="${t.id}" data-pinned="${t.is_pinned ? '1' : '0'}" title="${t.is_pinned ? 'Niet meer als belangrijk markeren' : 'Als belangrijk markeren'}">📌</button>`;
    const typeBadge = `<span class="template-type-badge ${t.type}">${typeLabel(t)}</span>`;
    const previewBtn = t.file_type === 'pdf'
      ? `<button class="btn-sm" data-on="preview-template" data-id="${t.id}">Bekijken</button>`
      : '';

    html += `<div class="template-card${t.is_pinned ? ' pinned' : ''}">
      <div class="template-card-header">
        <span class="template-icon">${icon}</span>
        <div class="template-info">
          <strong>${escapeText(t.name)}</strong>
          <span class="template-meta">${typeBadge} ${catLabel} · ${t.file_type.toUpperCase()}${updatedText}</span>
        </div>
        ${pinBtn}
      </div>
      ${vars}
      <div class="template-card-actions">
        ${previewBtn}
        <button class="btn-sm" data-on="download-template" data-id="${t.id}">Downloaden</button>
        <button class="btn-sm" data-on="edit-template" data-id="${t.id}">Bewerken</button>
        <button class="btn-sm danger" data-on="delete-template" data-id="${t.id}">Verwijderen</button>
      </div>
    </div>`;
  }
  html += '</div>';
  container.innerHTML = html;
}

export function updateUploadTypeHint(): void {
  const typeEl = document.getElementById('template-type') as HTMLSelectElement;
  const fileEl = document.getElementById('template-file') as HTMLInputElement;
  const hintEl = document.getElementById('template-type-hint');
  if (!typeEl) return;
  const isDocument = typeEl.value === 'document';
  if (fileEl) fileEl.accept = isDocument ? '.pdf,.docx,.xlsx' : '.docx,.xlsx';
  if (hintEl) {
    hintEl.textContent = isDocument
      ? 'Vast document (bijv. personeelshandboek of dossierindeling): geen variabelen, bedoeld om te raadplegen. Toegestaan: .pdf, .docx, .xlsx.'
      : 'Sjabloon met variabelen {naam}: variabelen worden gedetecteerd om later in te vullen. Toegestaan: .docx, .xlsx.';
  }
}

export function openUploadModal(): void {
  const nameEl = document.getElementById('template-name') as HTMLInputElement;
  const fileEl = document.getElementById('template-file') as HTMLInputElement;
  const catEl = document.getElementById('template-category') as HTMLSelectElement;
  const typeEl = document.getElementById('template-type') as HTMLSelectElement;

  if (nameEl) nameEl.value = '';
  if (fileEl) fileEl.value = '';
  if (catEl) catEl.value = 'overig';
  if (typeEl) typeEl.value = 'template';
  updateUploadTypeHint();

  if (fileEl) {
    fileEl.onchange = () => {
      const file = fileEl.files?.[0];
      if (!file) return;
      if (!nameEl?.value) {
        nameEl.value = file.name.replace(/\.(docx|xlsx|pdf)$/, '');
      }
    };
  }

  showModal('template-upload-modal');
}

export async function saveTemplate(): Promise<void> {
  const nameEl = document.getElementById('template-name') as HTMLInputElement;
  const catEl = document.getElementById('template-category') as HTMLSelectElement;
  const typeEl = document.getElementById('template-type') as HTMLSelectElement;
  const fileEl = document.getElementById('template-file') as HTMLInputElement;

  const name = nameEl?.value.trim() || '';
  const category = catEl?.value || 'overig';
  const type = (typeEl?.value === 'document' ? 'document' : 'template') as 'template' | 'document';
  const file = fileEl?.files?.[0];

  if (!name) { showNotice('Vul een naam in.', 'error'); return; }
  if (!file) { showNotice('Selecteer een bestand.', 'error'); return; }

  const formData = new FormData();
  formData.append('name', name);
  formData.append('category', category);
  formData.append('type', type);
  formData.append('template_file', file);

  try {
    const res = await fetch(`${API_BASE}/api/templates.php`, {
      method: 'POST',
      body: formData,
    });
    const json = await res.json();
    if (json.ok) {
      clearModalGuard('template-upload-modal');
      hideModal('template-upload-modal');
      showNotice(json.data?.replaced
        ? 'Document vervangen.'
        : (type === 'document' ? 'Document geüpload.' : 'Sjabloon geüpload.'), 'success');
      await loadTemplates();
    } else {
      showNotice(json.error || 'Fout bij uploaden.', 'error');
    }
  } catch {
    showNotice('Fout bij uploaden.', 'error');
  }
}

export function previewTemplate(templateId: number): void {
  const tpl = templates.find(t => t.id === templateId);
  if (!tpl) return;

  const titleEl = document.getElementById('template-preview-title');
  if (titleEl) titleEl.textContent = escapeText(tpl.name);
  const frame = document.getElementById('template-preview-frame') as HTMLIFrameElement | null;
  if (frame) frame.src = `${API_BASE}/api/templates.php?id=${tpl.id}&action=view`;

  showModal('template-preview-modal');
}

export async function downloadTemplate(templateId: number): Promise<void> {
  const tpl = templates.find(t => t.id === templateId);
  if (!tpl) return;

  const body = {
    action: 'download',
    template_id: tpl.id,
  };

  try {
    const res = await fetch(`${API_BASE}/api/templates.php`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': '*/*',
      },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      const json = await res.json();
      showNotice(json.error || 'Fout bij downloaden.', 'error');
      return;
    }

    const blob = await res.blob();
    const ext = tpl.file_type;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = tpl.name + '.' + ext;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    // Niet direct intrekken: sommige browsers breken de download dan af.
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);

    showNotice('Document gedownload.', 'success');
  } catch {
    showNotice('Fout bij downloaden.', 'error');
  }
}

export async function toggleTemplatePin(id: number, pinned: boolean): Promise<void> {
  try {
    const res = await fetch(`${API_BASE}/api/templates.php`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      },
      body: JSON.stringify({ action: 'pin', template_id: id, pinned }),
    });
    const json = await res.json();
    if (json.ok) {
      showNotice(pinned ? 'Als belangrijk gemarkeerd.' : 'Belangrijk-markering verwijderd.', 'success');
      await loadTemplates();
    } else {
      showNotice(json.error || 'Fout bij bijwerken.', 'error');
    }
  } catch {
    showNotice('Fout bij bijwerken.', 'error');
  }
}

export function openEditModal(templateId: number): void {
  const tpl = templates.find(t => t.id === templateId);
  if (!tpl) return;

  editingTemplateId = tpl.id;

  const nameEl = document.getElementById('template-edit-name') as HTMLInputElement | null;
  const catEl = document.getElementById('template-edit-category') as HTMLSelectElement | null;
  if (nameEl) nameEl.value = tpl.name;

  if (catEl) {
    const known = Object.keys(CATEGORY_LABELS);
    const options = [...new Set([...known, ...categories, tpl.category])];
    catEl.innerHTML = options.map(cat =>
      `<option value="${escapeText(cat)}"${cat === tpl.category ? ' selected' : ''}>${escapeText(CATEGORY_LABELS[cat] || cat)}</option>`
    ).join('');
  }

  showModal('template-edit-modal');
}

export async function saveTemplateEdit(): Promise<void> {
  if (editingTemplateId === null) return;

  const nameEl = document.getElementById('template-edit-name') as HTMLInputElement | null;
  const catEl = document.getElementById('template-edit-category') as HTMLSelectElement | null;
  const name = nameEl?.value.trim() || '';
  const category = catEl?.value || '';

  if (!name) { showNotice('Vul een naam in.', 'error'); return; }
  if (!category) { showNotice('Kies een categorie.', 'error'); return; }

  try {
    const res = await fetch(`${API_BASE}/api/templates.php?id=${editingTemplateId}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      },
      body: JSON.stringify({ name, category }),
    });
    const json = await res.json();
    if (json.ok) {
      clearModalGuard('template-edit-modal');
      hideModal('template-edit-modal');
      editingTemplateId = null;
      showNotice('Document bijgewerkt.', 'success');
      await loadTemplates();
    } else {
      showNotice(json.error || 'Fout bij bijwerken.', 'error');
    }
  } catch {
    showNotice('Fout bij bijwerken.', 'error');
  }
}

export async function deleteTemplate(id: number): Promise<void> {
  const tpl = templates.find(t => t.id === id);
  if (!tpl) return;

  const ok = await askConfirm(`Weet je zeker dat je "${tpl.name}" wilt verwijderen?`, { okText: 'Verwijderen' });
  if (!ok) return;

  try {
    const res = await fetch(`${API_BASE}/api/templates.php?id=${id}`, {
      method: 'DELETE',
    });
    const json = await res.json();
    if (json.ok) {
      showNotice('Document verwijderd.', 'success');
      await loadTemplates();
    } else {
      showNotice(json.error || 'Fout bij verwijderen.', 'error');
    }
  } catch {
    showNotice('Fout bij verwijderen.', 'error');
  }
}

export function initTemplates(): void {
  void loadTemplates();
}
