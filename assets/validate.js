export function required(value, label) {
  if (!value || (typeof value === 'string' && !value.trim())) return `${label} is verplicht.`;
  return null;
}

export function maxLength(value, max, label) {
  if (value && value.length > max) return `${label} mag maximaal ${max} tekens bevatten.`;
  return null;
}

export function minLength(value, min, label) {
  if (value && value.length < min) return `${label} moet minimaal ${min} tekens bevatten.`;
  return null;
}

export function email(value, label) {
  if (value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return `${label} is niet geldig.`;
  return null;
}

export function dateFormat(value, label) {
  if (value && !/^\d{4}-\d{2}-\d{2}$/.test(value)) return `Ongeldige ${label.toLowerCase()}.`;
  return null;
}

export function validate(noticeFn, ...rules) {
  for (const rule of rules) {
    const err = rule();
    if (err) { noticeFn(err, 'error'); return false; }
  }
  return true;
}
