export interface KbPosition {
  col: number;
  row: number;
}

export function isKbMoveKey(key: string): boolean {
  return ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(key);
}

export function moveKbFocus(
  col: number,
  row: number,
  colCount: number,
  rowsInCol: number[],
  key: string,
): KbPosition {
  const safeRows = rowsInCol.map(r => Math.max(0, r));
  const colClamped = Math.min(Math.max(0, col), Math.max(0, colCount - 1));
  const clampRow = (c: number, r: number): number => {
    const maxRow = Math.max(0, (safeRows[c] ?? 0) - 1);
    return Math.max(0, Math.min(r, maxRow));
  };
  const hasCards = (c: number): boolean => (safeRows[c] ?? 0) > 0;

  switch (key) {
    case 'ArrowLeft': {
      const c = colClamped - 1;
      if (c >= 0 && hasCards(c)) return { col: c, row: clampRow(c, row) };
      return { col: colClamped, row: clampRow(colClamped, row) };
    }
    case 'ArrowRight': {
      const c = colClamped + 1;
      if (c < colCount && hasCards(c)) return { col: c, row: clampRow(c, row) };
      return { col: colClamped, row: clampRow(colClamped, row) };
    }
    case 'ArrowUp': return { col: colClamped, row: clampRow(colClamped, row - 1) };
    case 'ArrowDown': return { col: colClamped, row: clampRow(colClamped, row + 1) };
    case 'Home': return { col: colClamped, row: clampRow(colClamped, 0) };
    case 'End': return { col: colClamped, row: clampRow(colClamped, safeRows[colClamped] ?? 0) };
    default: return { col: colClamped, row: clampRow(colClamped, row) };
  }
}

export function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable || target.getAttribute('contenteditable') === 'true') return true;
  if (target.closest('[contenteditable="true"]')) return true;
  return target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT';
}

/** Tijdsvenster (ms) waarin de tweede toets van een `g`-combinatie moet volgen. */
const G_SEQUENCE_TIMEOUT_MS = 1200;

export interface GlobalShortcutActions {
  /** Ctrl/Cmd+N — nieuw WWFT-dossier starten. */
  newDossier?: () => void;
  /** Ctrl/Cmd+S — het geopende dossier opslaan. */
  saveDossier?: () => void;
  /** `g d` — naar het dossier-overzicht. */
  goToDossiers?: () => void;
  /** `g k` — naar het klanten-overzicht. */
  goToClients?: () => void;
  /** `g p` — naar de planning. */
  goToPlanning?: () => void;
}

/**
 * Registreert globale toetsenbordsnelkoppelingen. Aanroepen bij app-start;
 * de teruggegeven functie ontkoppelt de listener weer.
 */
export function registerGlobalShortcuts(actions: GlobalShortcutActions): () => void {
  let pendingNext = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const clearPending = (): void => {
    pendingNext = false;
    if (timer !== undefined) {
      clearTimeout(timer);
      timer = undefined;
    }
  };

  const runSequence = (key: string): void => {
    switch (key) {
      case 'd':
        actions.goToDossiers?.();
        break;
      case 'k':
        actions.goToClients?.();
        break;
      case 'p':
        actions.goToPlanning?.();
        break;
    }
  };

  const handler = (e: KeyboardEvent): void => {
    if (isEditableTarget(e.target)) return;

    // Ctrl/Cmd + N → nieuw dossier
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'n') {
      e.preventDefault();
      actions.newDossier?.();
      return;
    }

    // Ctrl/Cmd + S → opslaan
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 's') {
      e.preventDefault();
      actions.saveDossier?.();
      return;
    }

    if (e.ctrlKey || e.metaKey || e.altKey) return;

    // Tweede toets van een `g`-combinatie (g d / g k / g p).
    if (pendingNext) {
      clearPending();
      e.preventDefault();
      runSequence(e.key.toLowerCase());
      return;
    }

    // Eerste toets: `g` opent de reeks.
    if (e.key.toLowerCase() === 'g') {
      clearPending();
      pendingNext = true;
      timer = setTimeout(clearPending, G_SEQUENCE_TIMEOUT_MS);
    }
  };

  document.addEventListener('keydown', handler);
  return () => {
    clearPending();
    document.removeEventListener('keydown', handler);
  };
}
