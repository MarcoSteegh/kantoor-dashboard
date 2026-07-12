
/**
 * @param {string} value
 * @param {string} label
 * @returns {string|null}
 */
export function required(value: string, label: string): string | null {
  if (!value || (typeof value === 'string' && !value.trim())) return `${label} is verplicht.`;
  return null;
}

/**
 * @param {string} value
 * @param {number} max
 * @param {string} label
 * @returns {string|null}
 */
export function maxLength(value: string, max: number, label: string): string | null {
  if (value && value.length > max) return `${label} mag maximaal ${max} tekens bevatten.`;
  return null;
}

export function minLength(value: string, min: number, label: string): string | null {
  if (value && value.length < min) return `${label} moet minimaal ${min} tekens bevatten.`;
  return null;
}

export function email(value: string, label: string): string | null {
  if (value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return `${label} is niet geldig.`;
  return null;
}

export function dateFormat(value: string, label: string): string | null {
  if (value && !/^\d{4}-\d{2}-\d{2}$/.test(value)) return `Ongeldige ${label.toLowerCase()}.`;
  return null;
}

type Rule = () => string | null;
type NoticeFn = (msg: string, type: string) => void;

export function validate(noticeFn: NoticeFn, ...rules: Rule[]): boolean {
  for (const rule of rules) {
    const err = rule();
    if (err) { noticeFn(err, 'error'); return false; }
  }
  return true;
}
