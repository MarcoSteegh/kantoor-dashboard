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
