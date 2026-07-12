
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

const COMMON_PASSWORDS = [
  'password1', 'password12', 'password123', 'password1234',
  'wachtwoord1', 'wachtwoord12', 'welkom123', 'welkom1234',
  'admin1234', 'admin12345', 'administrator1',
  'qwerty12345', 'qwerty123456', 'letmein123', 'changeme12',
  'iloveyou12', 'welcome123', 'welcome1234', 'master1234',
  'passw0rd12', 'passw0rd123', 'sunshine12', 'dragon1234',
  'monkey1234', 'abc123456', 'test123456', 'login12345',
  'gebruiker1', 'medewerker1',
];

export function password(value: string, label = 'Wachtwoord'): string | null {
  if (!value || value.length < 10) return `${label} moet minimaal 10 tekens bevatten.`;
  if (!/[A-Z]/.test(value)) return `${label} moet minimaal één hoofdletter bevatten.`;
  if (!/[0-9]/.test(value)) return `${label} moet minimaal één cijfer bevatten.`;
  if (COMMON_PASSWORDS.includes(value.toLowerCase())) {
    return `${label} is te voorspelbaar. Kies een uniek wachtwoord.`;
  }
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
