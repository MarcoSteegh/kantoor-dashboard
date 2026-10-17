import { API_BASE } from './config.ts';
import { store, Credential } from './store.ts';
import { escapeText } from './utils.ts';
import { apiRequest } from './api.ts';
import { showModal, hideModal, clearModalGuard } from './modal.ts';
import { showNotice } from './render.ts';
import { renderRotationBadge, renderRotationSummary } from './credential-rotation.ts';
import { askConfirm } from './confirm.ts';

const CATEGORY_LABELS: Record<string, string> = {
  overheid: 'Overheid',
  software: 'Software',
  hosting: 'Hosting',
  fiscaal: 'Fiscaal',
  accountancy: 'Accountancy',
  juridisch: 'Juridisch',
  overig: 'Overig',
};

const CATEGORY_ICONS: Record<string, string> = {
  overheid: '🏛️',
  software: '💻',
  hosting: '🌐',
  fiscaal: '💰',
  accountancy: '📊',
  juridisch: '⚖️',
  overig: '🔑',
};

export async function loadCredentials(): Promise<void> {
  try {
    const result = await apiRequest<{ data: Credential[]; total: number }>('GET', `${API_BASE}/api/credentials.php`);
    if (result.ok && result.data) {
      store.credentials = result.data.data || [];
    }
  } catch (e) {
    showNotice('Fout bij ophalen inloggegevens', 'error');
  }
  renderCredentialsList();
}

/** Client-side zoeken en filteren; vereist dat de volle set al geladen is. */
export function applyCredentialsFilters(): void {
  renderCredentialsList();
}

export function getFilteredCredentials(): Credential[] {
  const search = (document.getElementById('credentials-search') as HTMLInputElement)?.value || '';
  const filterCat = (document.getElementById('credentials-category-filter') as HTMLSelectElement)?.value || '';

  const query = search.trim().toLowerCase();
  return store.credentials
    .filter((cred) => {
      if (filterCat && cred.category !== filterCat) return false;
      if (
        query &&
        !cred.site_name.toLowerCase().includes(query) &&
        !cred.username.toLowerCase().includes(query) &&
        !(cred.notes || '').toLowerCase().includes(query)
      )
        return false;
      return true;
    })
    .sort((a, b) => a.site_name.localeCompare(b.site_name, 'nl'));
}

const CATEGORY_ORDER = ['accountancy', 'fiscaal', 'juridisch', 'overheid', 'software', 'hosting', 'overig'];

export function renderCredentialsList(): void {
  const container = document.getElementById('credentials-list');
  if (!container) return;

  const filterCat = (document.getElementById('credentials-category-filter') as HTMLSelectElement)?.value || '';

  const list = getFilteredCredentials();

  if (list.length === 0) {
    container.innerHTML = `<div class="empty-state" style="padding:var(--space-xl);text-align:center;color:var(--muted)">
      <p>Geen inloggegevens gevonden.</p>
      <p style="font-size:var(--font-sm)">Klik op "+ Nieuwe inlog" om toe te voegen.</p>
    </div>`;
    return;
  }

  let html = '';

  const summary = renderRotationSummary(list);
  if (summary) html += summary;

  if (filterCat) {
    html += '<div class="cred-grid">';
    for (const cred of list) {
      html += renderCredCard(cred);
    }
    html += '</div>';
  } else {
    const groups: Record<string, Credential[]> = {};
    for (const cred of list) {
      const cat = cred.category || 'overig';
      if (!groups[cat]) groups[cat] = [];
      groups[cat].push(cred);
    }

    const orderedCats = CATEGORY_ORDER.filter(c => groups[c]?.length);
    const extraCats = Object.keys(groups).filter(c => !CATEGORY_ORDER.includes(c));
    const allCats = [...orderedCats, ...extraCats];

    for (let i = 0; i < allCats.length; i++) {
      const cat = allCats[i];
      const items = groups[cat];
      const icon = CATEGORY_ICONS[cat] || '🔑';
      const label = CATEGORY_LABELS[cat] || cat;

      if (i > 0) html += '<hr class="cred-group-divider">';
      html += `<div class="cred-group-header"><span class="cred-group-icon">${icon}</span> ${escapeText(label)} <span class="cred-group-count">${items.length}</span></div>`;
      html += '<div class="cred-grid">';
      for (const cred of items) {
        html += renderCredCard(cred);
      }
      html += '</div>';
    }
  }

  container.innerHTML = html;
}

function renderCredCard(cred: Credential): string {
  const icon = CATEGORY_ICONS[cred.category] || '🔑';
  const catLabel = CATEGORY_LABELS[cred.category] || cred.category;
  const siteUrl = cred.url ? (cred.url.match(/^https?:\/\//) ? cred.url : 'https://' + cred.url) : '';
  const urlLink = siteUrl ? `<a href="${escapeText(siteUrl)}" target="_blank" rel="noopener" class="cred-url" title="Open site">↗</a>` : '';

  const rotationDue = cred.rotation?.rotation_due ?? false;
  const rotationBadge = renderRotationBadge(cred);

  return `<div class="cred-card${rotationDue ? ' cred-card-rotation' : ''}" data-id="${cred.id}">
    <div class="cred-header">
      <span class="cred-icon">${icon}</span>
      <div class="cred-title">
        <span class="cred-site-name">${escapeText(cred.site_name)}</span>
        ${urlLink}
      </div>
      <span class="cred-category">${escapeText(catLabel)}</span>
    </div>
    ${rotationBadge}
    <div class="cred-fields">
      <div class="cred-field">
        <span class="cred-label">Gebruikersnaam</span>
        <div class="cred-value-row">
          <span class="cred-value" id="cred-user-${cred.id}">${escapeText(cred.username)}</span>
          <button class="cred-copy-btn" data-copy="${escapeText(cred.username)}" title="Kopieer gebruikersnaam">📋</button>
        </div>
      </div>
      <div class="cred-field">
        <span class="cred-label">Wachtwoord</span>
        <div class="cred-value-row">
          <span class="cred-value cred-password" id="cred-pass-${cred.id}">••••••••</span>
          <button class="cred-toggle-btn" data-id="${cred.id}" title="Toon/verberg wachtwoord">👁️</button>
          <button class="cred-copy-pass-btn" data-id="${cred.id}" title="Kopieer wachtwoord">📋</button>
        </div>
      </div>
      ${cred.notes ? `<div class="cred-field"><span class="cred-label">Notities</span><span class="cred-value cred-notes">${escapeText(cred.notes)}</span></div>` : ''}
    </div>
    <div class="cred-actions">
      <button class="btn-sm" data-on="edit-credential" data-id="${cred.id}">Bewerken</button>
      <button class="btn-sm btn-danger" data-on="delete-credential" data-id="${cred.id}">Verwijderen</button>
    </div>
  </div>`;
}

export async function openCredentialModal(id?: number): Promise<void> {
  const titleEl = document.getElementById('credential-modal-title');
  const idEl = document.getElementById('credential-modal-id') as HTMLInputElement;
  const siteEl = document.getElementById('credential-site-name') as HTMLInputElement;
  const urlEl = document.getElementById('credential-url') as HTMLInputElement;
  const userEl = document.getElementById('credential-username') as HTMLInputElement;
  const passEl = document.getElementById('credential-password') as HTMLInputElement;
  const catEl = document.getElementById('credential-category') as HTMLSelectElement;
  const notesEl = document.getElementById('credential-notes') as HTMLTextAreaElement;

  if (id) {
    if (titleEl) titleEl.textContent = 'Inlog bewerken';
    const cred = store.credentials.find(c => c.id === id);
    if (cred && idEl) {
      idEl.value = String(id);
      if (siteEl) siteEl.value = cred.site_name;
      if (urlEl) urlEl.value = cred.url || '';
      if (userEl) userEl.value = cred.username;
      if (passEl) { passEl.value = ''; passEl.placeholder = 'Laat leeg om niet te wijzigen'; }
      if (catEl) catEl.value = cred.category;
      if (notesEl) notesEl.value = cred.notes || '';
    }
  } else {
    if (titleEl) titleEl.textContent = 'Nieuwe inlog';
    if (idEl) idEl.value = '';
    if (siteEl) siteEl.value = '';
    if (urlEl) urlEl.value = '';
    if (userEl) userEl.value = '';
    if (passEl) { passEl.value = ''; passEl.placeholder = 'Wachtwoord'; }
    if (catEl) catEl.value = 'overig';
    if (notesEl) notesEl.value = '';
  }
  showModal('credential-modal');
}

export async function saveCredential(): Promise<void> {
  const idEl = document.getElementById('credential-modal-id') as HTMLInputElement;
  const siteEl = document.getElementById('credential-site-name') as HTMLInputElement;
  const urlEl = document.getElementById('credential-url') as HTMLInputElement;
  const userEl = document.getElementById('credential-username') as HTMLInputElement;
  const passEl = document.getElementById('credential-password') as HTMLInputElement;
  const catEl = document.getElementById('credential-category') as HTMLSelectElement;
  const notesEl = document.getElementById('credential-notes') as HTMLTextAreaElement;

  const id = idEl?.value ? Number(idEl.value) : 0;
  const siteName = siteEl?.value.trim() || '';
  const url = urlEl?.value.trim() || null;
  const username = userEl?.value.trim() || '';
  const password = passEl?.value || '';
  const category = catEl?.value || 'overig';
  const notes = notesEl?.value.trim() || null;

  if (!siteName || !username) {
    showNotice('Site en gebruikersnaam zijn verplicht.', 'error');
    return;
  }
  if (!id && !password) {
    showNotice('Wachtwoord is verplicht bij een nieuwe inlog.', 'error');
    return;
  }

  const body: Record<string, unknown> = { site_name: siteName, url, username, category, notes };
  if (password) body.password = password;

  try {
    if (id) {
      const result = await apiRequest('PUT', `${API_BASE}/api/credentials.php?id=${id}`, body);
      if (result.ok) {
        showNotice('Inlog bijgewerkt.', 'success');
        clearModalGuard('credential-modal');
        hideModal('credential-modal');
        await loadCredentials();
      } else {
        showNotice(result.error || 'Fout bij bijwerken.', 'error');
      }
    } else {
      const result = await apiRequest('POST', `${API_BASE}/api/credentials.php`, body);
      if (result.ok) {
        showNotice('Inlog aangemaakt.', 'success');
        clearModalGuard('credential-modal');
        hideModal('credential-modal');
        await loadCredentials();
      } else {
        showNotice(result.error || 'Fout bij aanmaken.', 'error');
      }
    }
  } catch (e) {
    showNotice('Er is een fout opgetreden.', 'error');
  }
}

export async function deleteCredential(id: number): Promise<void> {
  const cred = store.credentials.find(c => c.id === id);
  if (!cred) return;
  const ok = await askConfirm(`Weet je zeker dat je "${cred.site_name}" wilt verwijderen?`, { okText: 'Verwijderen' });
  if (!ok) return;

  try {
    const result = await apiRequest('DELETE', `${API_BASE}/api/credentials.php?id=${id}`);
    if (result.ok) {
      showNotice('Inlog verwijderd.', 'success');
      await loadCredentials();
    } else {
      showNotice(result.error || 'Fout bij verwijderen.', 'error');
    }
  } catch (e) {
    showNotice('Er is een fout opgetreden.', 'error');
  }
}

export async function togglePassword(id: number): Promise<void> {
  const passEl = document.getElementById(`cred-pass-${id}`);
  if (!passEl) return;

  if (passEl.textContent !== '••••••••') {
    passEl.textContent = '••••••••';
    return;
  }

  try {
    const result = await apiRequest<{ password: string }>('GET', `${API_BASE}/api/credentials.php?action=password&id=${id}`);
    if (result.ok && result.data) {
      passEl.textContent = result.data.password;
      passEl.classList.add('cred-password-visible');
    }
  } catch (e) {
    showNotice('Fout bij ophalen wachtwoord.', 'error');
  }
}

export function copyToClipboard(text: string, label: string): void {
  navigator.clipboard.writeText(text).then(() => {
    showNotice(`${label} gekopieerd.`, 'success');
  }).catch(() => {
    showNotice('Kopiëren mislukt.', 'error');
  });
}

let parsedEntries: { username: string; password: string; site_name: string }[] = [];

export function openImportModal(): void {
  const statusEl = document.getElementById('import-status');
  const resultsEl = document.getElementById('import-results');
  const fileInput = document.getElementById('import-file-input') as HTMLInputElement;
  const fileNameEl = document.getElementById('import-file-name');
  const importBtn = document.getElementById('import-selected-btn');

  if (statusEl) statusEl.style.display = 'none';
  if (resultsEl) resultsEl.style.display = 'none';
  if (fileInput) fileInput.value = '';
  if (fileNameEl) fileNameEl.textContent = '';
  if (importBtn) importBtn.style.display = 'none';
  parsedEntries = [];
  showModal('import-modal');
}

export async function handleDocumentUpload(): Promise<void> {
  const fileInput = document.getElementById('import-file-input') as HTMLInputElement;
  const statusEl = document.getElementById('import-status');
  const resultsEl = document.getElementById('import-results');
  const entriesListEl = document.getElementById('import-entries-list');
  const importBtn = document.getElementById('import-selected-btn');
  const fileNameEl = document.getElementById('import-file-name');

  if (!fileInput?.files?.length) {
    showNotice('Kies eerst een bestand.', 'error');
    return;
  }

  const file = fileInput.files[0];
  if (fileNameEl) fileNameEl.textContent = file.name;

  if (statusEl) {
    statusEl.style.display = 'block';
    statusEl.textContent = 'Bestand wordt geparsed...';
  }
  if (resultsEl) resultsEl.style.display = 'none';
  if (importBtn) importBtn.style.display = 'none';

  const formData = new FormData();
  formData.append('document', file);

  try {
    const res = await fetch(`${API_BASE}/api/parse-document.php`, {
      method: 'POST',
      headers: { 'X-CSRF-Token': store.csrfToken || '' },
      body: formData,
    });
    const data = await res.json() as { ok: boolean; error?: string; data?: { entries: { username: string; password: string; site_name: string }[]; raw_text: string; total_found: number } };

    if (!data.ok) {
      if (statusEl) statusEl.textContent = 'Fout: ' + (data.error || 'Onbekende fout');
      return;
    }

    const entries = data.data?.entries || [];
    parsedEntries = entries;

    if (entries.length === 0) {
      if (statusEl) statusEl.textContent = 'Geen inloggegevens gevonden in het document.';
      return;
    }

    if (statusEl) {
      statusEl.textContent = `${entries.length} mogelijke inloggegevens gevonden. Selecteer wat je wilt importeren.`;
    }

    if (entriesListEl) {
      let html = '<table class="audit-table"><thead><tr><th style="width:40px"><input type="checkbox" id="import-check-all" aria-label="Alle rijen selecteren" checked></th><th>Site</th><th>Gebruikersnaam</th><th>Wachtwoord</th></tr></thead><tbody>';
      entries.forEach((entry, i) => {
        const maskedPw = entry.password ? '••••••••' : '<em style="color:var(--muted)">geen</em>';
        const rowNr = i + 1;
        html += `<tr>
          <td><input type="checkbox" name="import_entry_check" class="import-entry-check" data-index="${i}" aria-label="Rij ${rowNr} selecteren" checked></td>
          <td><input type="text" name="import_site_edit" class="import-site-edit" data-index="${i}" value="${escapeText(entry.site_name)}" aria-label="Site (rij ${rowNr})" style="width:100%;border:1px solid var(--line);border-radius:var(--radius-sm);padding:4px 6px;font-size:var(--font-sm)"></td>
          <td><input type="text" name="import_user_edit" class="import-user-edit" data-index="${i}" value="${escapeText(entry.username)}" aria-label="Gebruikersnaam (rij ${rowNr})" style="width:100%;border:1px solid var(--line);border-radius:var(--radius-sm);padding:4px 6px;font-size:var(--font-sm)"></td>
          <td style="font-family:monospace">${maskedPw}</td>
        </tr>`;
      });
      html += '</tbody></table>';
      entriesListEl.innerHTML = html;

      document.getElementById('import-check-all')?.addEventListener('change', (e) => {
        const checked = (e.target as HTMLInputElement).checked;
        document.querySelectorAll('.import-entry-check').forEach(cb => {
          (cb as HTMLInputElement).checked = checked;
        });
      });
    }

    if (resultsEl) resultsEl.style.display = 'block';
    if (importBtn) importBtn.style.display = '';
  } catch (e) {
    if (statusEl) statusEl.textContent = 'Fout bij verwerken bestand.';
  }
}

export async function importSelectedEntries(): Promise<void> {
  const checkboxes = document.querySelectorAll('.import-entry-check:checked') as NodeListOf<HTMLInputElement>;
  if (checkboxes.length === 0) {
    showNotice('Selecteer minimaal één entry om te importeren.', 'error');
    return;
  }

  const siteInputs = document.querySelectorAll('.import-site-edit') as NodeListOf<HTMLInputElement>;
  const userInputs = document.querySelectorAll('.import-user-edit') as NodeListOf<HTMLInputElement>;
  const siteMap: Record<number, string> = {};
  const userMap: Record<number, string> = {};
  siteInputs.forEach(el => { siteMap[Number(el.dataset.index)] = el.value; });
  userInputs.forEach(el => { userMap[Number(el.dataset.index)] = el.value; });

  let imported = 0;
  let failed = 0;

  for (const cb of checkboxes) {
    const idx = Number(cb.dataset.index);
    const entry = parsedEntries[idx];
    if (!entry) continue;

    const body = {
      site_name: siteMap[idx] || entry.site_name,
      username: userMap[idx] || entry.username,
      password: entry.password,
      category: 'overig',
    };

    try {
      const result = await apiRequest('POST', `${API_BASE}/api/credentials.php`, body);
      if (result.ok) imported++;
      else failed++;
    } catch {
      failed++;
    }
  }

  if (failed > 0) {
    showNotice(`${imported} geïmporteerd, ${failed} mislukt.`, failed > imported ? 'error' : 'success');
  } else {
    showNotice(`${imported} inloggegevens geïmporteerd.`, 'success');
  }

  clearModalGuard('import-modal');
  hideModal('import-modal');
  await loadCredentials();
}
