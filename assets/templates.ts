import { API_BASE } from './config.ts';
import { showModal, hideModal } from './modal.ts';
import { showNotice } from './render.ts';

interface Template {
  id: number;
  name: string;
  category: string;
  file_type: string;
  variables: string[];
  uploaded_by: number;
  created_at: string;
}

let templates: Template[] = [];
let categories: string[] = [];
let selectedTemplate: Template | null = null;

const CATEGORY_LABELS: Record<string, string> = {
  accountancy: 'Accountancy',
  fiscaal: 'Fiscaal',
  juridisch: 'Juridisch',
  overig: 'Overig',
};

export async function loadTemplates(): Promise<void> {
  const search = (document.getElementById('templates-search') as HTMLInputElement)?.value || '';
  const category = (document.getElementById('templates-category-filter') as HTMLSelectElement)?.value || '';

  const params = new URLSearchParams();
  if (search) params.set('search', search);
  if (category) params.set('category', category);

  try {
    const res = await fetch(`${API_BASE}/api/templates.php?${params}`, {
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

  if (templates.length === 0) {
    container.innerHTML = `<div class="empty-state" style="padding:var(--space-xl);text-align:center;color:var(--muted)">
      <p>Geen sjablonen gevonden.</p>
      <p style="font-size:var(--font-sm)">Klik op "+ Sjabloon uploaden" om toe te voegen.</p>
    </div>`;
    return;
  }

  let html = '<div class="templates-grid">';
  for (const t of templates) {
    const icon = t.file_type === 'docx' ? '📝' : '📊';
    const catLabel = CATEGORY_LABELS[t.category] || t.category;
    const vars = t.variables.length > 0
      ? `<div class="template-vars">${t.variables.map(v => `<code>{${v}}</code>`).join(' ')}</div>`
      : '<div class="template-vars" style="color:var(--muted)">Geen variabelen</div>';

    html += `<div class="template-card">
      <div class="template-card-header">
        <span class="template-icon">${icon}</span>
        <div class="template-info">
          <strong>${escapeHTML(t.name)}</strong>
          <span class="template-meta">${catLabel} · ${t.file_type.toUpperCase()}</span>
        </div>
      </div>
      ${vars}
      <div class="template-card-actions">
        <button class="btn-sm" data-on="generate-template" data-id="${t.id}">Genereren</button>
        <button class="btn-sm" data-on="delete-template" data-id="${t.id}">Verwijderen</button>
      </div>
    </div>`;
  }
  html += '</div>';
  container.innerHTML = html;
}

export function openUploadModal(): void {
  const nameEl = document.getElementById('template-name') as HTMLInputElement;
  const fileEl = document.getElementById('template-file') as HTMLInputElement;
  const catEl = document.getElementById('template-category') as HTMLSelectElement;
  const varsEl = document.getElementById('template-vars-preview');

  if (nameEl) nameEl.value = '';
  if (fileEl) fileEl.value = '';
  if (catEl) catEl.value = 'overig';
  if (varsEl) varsEl.textContent = '';

  if (fileEl) {
    fileEl.onchange = () => {
      const file = fileEl.files?.[0];
      if (!file) return;
      if (!nameEl?.value) {
        nameEl.value = file.name.replace(/\.(docx|xlsx)$/, '');
      }
    };
  }

  showModal('template-upload-modal');
}

export async function saveTemplate(): Promise<void> {
  const nameEl = document.getElementById('template-name') as HTMLInputElement;
  const catEl = document.getElementById('template-category') as HTMLSelectElement;
  const fileEl = document.getElementById('template-file') as HTMLInputElement;

  const name = nameEl?.value.trim() || '';
  const category = catEl?.value || 'overig';
  const file = fileEl?.files?.[0];

  if (!name) { showNotice('Vul een naam in.', 'error'); return; }
  if (!file) { showNotice('Selecteer een bestand.', 'error'); return; }

  const formData = new FormData();
  formData.append('name', name);
  formData.append('category', category);
  formData.append('template_file', file);

  try {
    const res = await fetch(`${API_BASE}/api/templates.php`, {
      method: 'POST',
      body: formData,
    });
    const json = await res.json();
    if (json.ok) {
      hideModal('template-upload-modal');
      showNotice('Sjabloon geüpload.', 'success');
      await loadTemplates();
    } else {
      showNotice(json.error || 'Fout bij uploaden.', 'error');
    }
  } catch {
    showNotice('Fout bij uploaden.', 'error');
  }
}

export function openGenerateModal(templateId: number): void {
  const tpl = templates.find(t => t.id === templateId);
  if (!tpl) return;
  selectedTemplate = tpl;

  const infoEl = document.getElementById('template-generate-info');
  const fieldsEl = document.getElementById('template-generate-fields');

  if (infoEl) infoEl.textContent = `${tpl.name} (${tpl.file_type.toUpperCase()})`;

  if (fieldsEl) {
    if (tpl.variables.length === 0) {
      fieldsEl.innerHTML = '<p style="color:var(--muted)">Dit sjabloon bevat geen variabelen.</p>';
    } else {
      let html = '';
      for (const v of tpl.variables) {
        html += `<div class="form-group"><label for="tpl-var-${v}">${v}</label><input id="tpl-var-${v}" type="text" data-var="${v}" placeholder="{${v}}"></div>`;
      }
      fieldsEl.innerHTML = html;
    }
  }

  showModal('template-generate-modal');
}

export async function downloadGenerated(): Promise<void> {
  if (!selectedTemplate) return;

  const vars: Record<string, string> = {};
  const inputs = document.querySelectorAll('#template-generate-fields input[data-var]') as NodeListOf<HTMLInputElement>;
  inputs.forEach(inp => {
    const key = inp.dataset.var || '';
    vars[key] = inp.value;
  });

  const body = {
    action: 'generate',
    template_id: selectedTemplate.id,
    variables: vars,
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
      showNotice(json.error || 'Fout bij genereren.', 'error');
      return;
    }

    const blob = await res.blob();
    const ext = selectedTemplate.file_type;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${selectedTemplate.name}_gegenereerd.${ext}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    hideModal('template-generate-modal');
    showNotice('Document gedownload.', 'success');
  } catch {
    showNotice('Fout bij genereren.', 'error');
  }
}

export async function deleteTemplate(id: number): Promise<void> {
  const tpl = templates.find(t => t.id === id);
  if (!tpl) return;

  if (!confirm(`Weet je zeker dat je "${tpl.name}" wilt verwijderen?`)) return;

  try {
    const res = await fetch(`${API_BASE}/api/templates.php?id=${id}`, {
      method: 'DELETE',
    });
    const json = await res.json();
    if (json.ok) {
      showNotice('Sjabloon verwijderd.', 'success');
      await loadTemplates();
    } else {
      showNotice(json.error || 'Fout bij verwijderen.', 'error');
    }
  } catch {
    showNotice('Fout bij verwijderen.', 'error');
  }
}

function escapeHTML(str: string): string {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function initTemplates(): void {
  void loadTemplates();
}
