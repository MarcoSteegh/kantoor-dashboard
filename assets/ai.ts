import { showNotice } from './render.ts';
import { escapeText } from './utils.ts';
import { byId } from './dom.ts';
import { showModal, hideModal } from './modal.ts';
import { AI_PROMPTS, type AIPrompt } from './ai-prompts.ts';

export { AI_PROMPTS };
export type { AIPrompt };

const CUSTOM_PROMPTS_KEY = 'ai-custom-prompts';

/** Lees door de gebruiker toegevoegde prompts uit localStorage. */
function loadCustomPrompts(): AIPrompt[] {
  try {
    const raw = localStorage.getItem(CUSTOM_PROMPTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((p): p is AIPrompt =>
        !!p && typeof p.id === 'string' && typeof p.title === 'string' && typeof p.text === 'string',
      )
      .map((p) => ({ ...p, category: p.category || 'Overig' }));
  } catch {
    return [];
  }
}

function saveCustomPrompts(prompts: AIPrompt[]): void {
  try {
    localStorage.setItem(CUSTOM_PROMPTS_KEY, JSON.stringify(prompts));
  } catch {
    showNotice('Opslaan van eigen prompt mislukt.', 'error');
  }
}

/** Volledige set prompts (ingebouwd + eigen). */
export function getAllPrompts(): AIPrompt[] {
  return [...AI_PROMPTS, ...loadCustomPrompts()];
}

export function getPromptById(id: string): AIPrompt | undefined {
  return getAllPrompts().find((p) => p.id === id);
}

function currentFilters(): { search: string; category: string } {
  const search = (byId<HTMLInputElement>('ai-prompts-search')?.value || '').trim().toLowerCase();
  const category = byId<HTMLSelectElement>('ai-prompts-category-filter')?.value || '';
  return { search, category };
}

function updateCategoryFilter(): void {
  const select = byId<HTMLSelectElement>('ai-prompts-category-filter');
  if (!select) return;
  const current = select.value;
  const cats = Array.from(new Set(getAllPrompts().map((p) => p.category))).sort();
  select.innerHTML = '<option value="">Alle categorieën</option>';
  for (const cat of cats) {
    const opt = document.createElement('option');
    opt.value = cat;
    opt.textContent = cat;
    if (cat === current) opt.selected = true;
    select.appendChild(opt);
  }
}

export function applyAIPromptsFilters(): void {
  renderAIPrompts();
}

export function renderAIPrompts(): void {
  const container = document.getElementById('ai-prompts-list');
  if (!container) return;

  updateCategoryFilter();

  const { search, category } = currentFilters();
  const filtered = getAllPrompts().filter((p) => {
    if (search && !p.title.toLowerCase().includes(search) && !p.text.toLowerCase().includes(search)) return false;
    if (category && p.category !== category) return false;
    return true;
  });

  if (filtered.length === 0) {
    container.innerHTML = `<div class="empty-state" style="padding:var(--space-xl);text-align:center;color:var(--muted)">
      <p>Geen prompts gevonden.</p>
      <p style="font-size:var(--font-sm)">Pas je zoekopdracht aan of voeg een eigen prompt toe.</p>
    </div>`;
    return;
  }

  container.innerHTML = filtered.map(renderPromptCard).join('');
}

function renderPromptCard(p: AIPrompt): string {
  const isCustom = !AI_PROMPTS.some((b) => b.id === p.id);
  const deleteBtn = isCustom
    ? `<button type="button" class="btn-sm" data-on="delete-ai-prompt" data-prompt-id="${escapeText(p.id)}" aria-label="Prompt verwijderen">Verwijderen</button>`
    : '';
  return `<div class="ai-card">
    <div class="ai-card-header">
      <h3 class="ai-card-title">${escapeText(p.title)}</h3>
      <span class="ai-category">${escapeText(p.category)}</span>
    </div>
    <pre class="ai-prompt-text">${escapeText(p.text)}</pre>
    <div class="actions">
      <button type="button" data-on="copy-ai-prompt" data-prompt-id="${escapeText(p.id)}" aria-label="Prompt kopiëren naar het klembord">Kopiëren</button>
      ${deleteBtn}
    </div>
  </div>`;
}

export function copyAIPrompt(el: HTMLElement): void {
  const id = el.dataset.promptId;
  const prompt = id ? getPromptById(id) : undefined;
  if (!prompt) return;
  copyText(prompt.text);
}

export function triggerImportPrompts(): void {
  const input = byId<HTMLInputElement>('ai-prompts-import-input');
  if (input) input.click();
}

export function handleImportPromptsFile(file: File): void {
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(String(reader.result || '[]'));
      const arr = Array.isArray(parsed) ? parsed : (parsed?.prompts ?? []);
      if (!Array.isArray(arr)) throw new Error('Ongeldig formaat');
      const custom = loadCustomPrompts();
      let added = 0;
      for (const item of arr) {
        if (!item || typeof item.title !== 'string' || typeof item.text !== 'string') continue;
        const id = typeof item.id === 'string' && item.id ? item.id : 'custom-' + Date.now().toString(36) + '-' + added;
        custom.push({
          id,
          title: item.title.trim(),
          category: (typeof item.category === 'string' && item.category) ? item.category : 'Overig',
          text: item.text,
        });
        added++;
      }
      if (added === 0) {
        showNotice('Geen geldige prompts gevonden in het bestand.', 'error');
        return;
      }
      saveCustomPrompts(custom);
      renderAIPrompts();
      showNotice(`${added} prompt(s) geïmporteerd.`, 'success');
    } catch (e) {
      showNotice('Import mislukt: ' + (e instanceof Error ? e.message : String(e)), 'error');
    }
  };
  reader.onerror = () => showNotice('Bestand kon niet worden gelezen.', 'error');
  reader.readAsText(file);
}

export function openAddPromptModal(): void {
  const titleEl = byId<HTMLInputElement>('ai-prompt-title-input');
  if (titleEl) titleEl.value = '';
  const catEl = byId<HTMLSelectElement>('ai-prompt-category');
  if (catEl) catEl.value = 'Fiscaal';
  const textEl = byId<HTMLTextAreaElement>('ai-prompt-text');
  if (textEl) textEl.value = '';
  showModal('ai-prompt-modal');
}

export function saveCustomPrompt(): void {
  const titleEl = byId<HTMLInputElement>('ai-prompt-title-input');
  const catEl = byId<HTMLSelectElement>('ai-prompt-category');
  const textEl = byId<HTMLTextAreaElement>('ai-prompt-text');
  const title = (titleEl?.value || '').trim();
  const text = (textEl?.value || '').trim();
  if (!title || !text) {
    showNotice('Titel en prompt zijn verplicht.', 'error');
    return;
  }
  const custom = loadCustomPrompts();
  const id = 'custom-' + Date.now().toString(36);
  custom.push({ id, title, category: catEl?.value || 'Overig', text });
  saveCustomPrompts(custom);
  hideModal('ai-prompt-modal');
  renderAIPrompts();
  showNotice('Prompt opgeslagen.', 'success');
}

export function deleteCustomPrompt(id: string): void {
  const custom = loadCustomPrompts().filter((p) => p.id !== id);
  saveCustomPrompts(custom);
  renderAIPrompts();
  showNotice('Prompt verwijderd.', 'success');
}

function copyText(text: string): void {
  const finish = (ok: boolean) =>
    showNotice(
      ok ? 'Prompt gekopieerd.' : 'Kopiëren mislukt.',
      ok ? 'success' : 'error',
    );

  const clipboard: Clipboard | undefined = navigator.clipboard;
  if (clipboard?.writeText) {
    clipboard
      .writeText(text)
      .then(() => finish(true))
      .catch(() => finish(false));
    return;
  }

  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok =
      typeof document.execCommand === 'function' &&
      document.execCommand('copy');
    document.body.removeChild(ta);
    finish(ok);
  } catch {
    finish(false);
  }
}