import { describe, expect, it, vi } from 'vitest';
import { required, maxLength, minLength, email, dateFormat, password, validate } from '../assets/validate.ts';

describe('required', () => {
  it('meldt lege en alleen-spaties-waarden', () => {
    expect(required('', 'Naam')).toBe('Naam is verplicht.');
    expect(required('   ', 'Naam')).toBe('Naam is verplicht.');
    expect(required(null as unknown as string, 'Naam')).toBe('Naam is verplicht.');
  });

  it('accepteert een ingevulde waarde', () => {
    expect(required('Anna', 'Naam')).toBeNull();
  });
});

describe('maxLength / minLength', () => {
  it('controleert de maximumlengte', () => {
    expect(maxLength('abcdef', 5, 'Omschrijving')).toBe('Omschrijving mag maximaal 5 tekens bevatten.');
    expect(maxLength('abc', 5, 'Omschrijving')).toBeNull();
    expect(maxLength('', 5, 'Omschrijving')).toBeNull();
  });

  it('controleert de minimumlengte', () => {
    expect(minLength('ab', 3, 'Code')).toBe('Code moet minimaal 3 tekens bevatten.');
    expect(minLength('abc', 3, 'Code')).toBeNull();
    expect(minLength('', 3, 'Code')).toBeNull();
  });
});

describe('email / dateFormat', () => {
  it('accepteert geldige e-mails', () => {
    expect(email('a@b.nl', 'E-mail')).toBeNull();
    expect(email('', 'E-mail')).toBeNull();
  });

  it('wijst ongeldige e-mails af', () => {
    expect(email('geen-mail', 'E-mail')).toBe('E-mail is niet geldig.');
    expect(email('a@b', 'E-mail')).toBe('E-mail is niet geldig.');
  });

  it('controleert het datumformaat', () => {
    expect(dateFormat('2026-08-14', 'Deadline')).toBeNull();
    expect(dateFormat('14-08-2026', 'Deadline')).toBe('Ongeldige deadline.');
    expect(dateFormat('', 'Deadline')).toBeNull();
  });
});

describe('password', () => {
  it('eist minimaal 10 tekens', () => {
    expect(password('Kort1A')).toBe('Wachtwoord moet minimaal 10 tekens bevatten.');
  });

  it('eist een hoofdletter', () => {
    expect(password('alledag1234')).toBe('Wachtwoord moet minimaal één hoofdletter bevatten.');
  });

  it('eist een cijfer', () => {
    expect(password('Geencijfers')).toBe('Wachtwoord moet minimaal één cijfer bevatten.');
  });

  it('wijst veelvoorkomende wachtwoorden af', () => {
    expect(password('Welcome1234')).toBe('Wachtwoord is te voorspelbaar. Kies een uniek wachtwoord.');
  });

  it('accepteert een sterk wachtwoord', () => {
    expect(password('R3geltje123!')).toBeNull();
  });
});

describe('validate', () => {
  it('roept noticeFn met de eerste fout en stopt', () => {
    const notice = vi.fn();
    const r1 = vi.fn().mockReturnValue('Fout één');
    const r2 = vi.fn().mockReturnValue('Fout twee');
    const ok = validate(notice, r1, r2);
    expect(ok).toBe(false);
    expect(notice).toHaveBeenCalledWith('Fout één', 'error');
    expect(r2).not.toHaveBeenCalled();
  });

  it('retourneert true als alle regels slagen', () => {
    const notice = vi.fn();
    const ok = validate(notice, vi.fn().mockReturnValue(null), vi.fn().mockReturnValue(null));
    expect(ok).toBe(true);
    expect(notice).not.toHaveBeenCalled();
  });
});
