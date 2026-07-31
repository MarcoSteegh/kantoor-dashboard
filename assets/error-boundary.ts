import { showNotice } from './render.ts';
import { debugMode } from './config.ts';

let errorCount = 0;
const MAX_ERRORS = 10;

function handleError(title: string, error: unknown): void {
  errorCount++;
  if (errorCount > MAX_ERRORS) return;

  const msg = error instanceof Error ? error.message : String(error);
  const detail = error instanceof Error && error.stack ? '\n' + error.stack.split('\n').slice(0, 3).join('\n') : '';
  showNotice(`${title}: ${msg}`, 'error');
  if (debugMode) console.error(`[ErrorBoundary] ${title}:`, error);
}

export function initErrorBoundary(): void {
  window.addEventListener('error', (event: ErrorEvent) => {
    event.preventDefault();
    handleError('Onverwachte fout', event.error);
  });

  window.addEventListener('unhandledrejection', (event: PromiseRejectionEvent) => {
    event.preventDefault();
    handleError('Onafgehandelde belofte', event.reason);
  });
}

export function wrapAsync<T>(fn: () => Promise<T>, context: string): Promise<T | null> {
  return fn().catch(err => {
    handleError(`Fout bij ${context}`, err);
    return null;
  });
}

export function renderErrorFallback(container: HTMLElement, error: unknown, retry?: () => void): void {
  const msg = error instanceof Error ? error.message : String(error);
  container.innerHTML = `
    <div style="padding:16px;text-align:center;color:var(--error,#dc3545)">
      <p style="margin:0 0 8px"><strong>Er is een fout opgetreden</strong></p>
      <p style="margin:0 0 12px;font-size:0.9em;color:var(--muted,#6c757d)">${escapeHTML(msg)}</p>
      ${retry ? '<button onclick="this.closest(\'[data-error]\').dispatchEvent(new CustomEvent(\'retry\'))" style="padding:6px 16px;cursor:pointer;border:1px solid var(--border,#ddd);border-radius:4px;background:var(--panel,#fff)">Probeer opnieuw</button>' : ''}
    </div>`;
  container.setAttribute('data-error', 'true');
  if (retry) {
    container.addEventListener('retry', () => retry(), { once: true });
  }
}

function escapeHTML(str: string): string {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
