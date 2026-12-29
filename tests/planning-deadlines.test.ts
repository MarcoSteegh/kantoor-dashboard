import { describe, expect, it } from 'vitest';
import { btwTypesForRegime, defaultPlanningDeadline, isBtwPlanningType } from '../assets/planning-deadlines.ts';

describe('defaultPlanningDeadline', () => {
  it('berekent de fiscale standaarddeadlines voor kwartalen, jaarrekening en aangiften', () => {
    expect(defaultPlanningDeadline('btw_q1', 2027)).toBe('2027-04-30');
    expect(defaultPlanningDeadline('btw_q2', 2027)).toBe('2027-07-31');
    expect(defaultPlanningDeadline('btw_q3', 2027)).toBe('2027-10-31');
    expect(defaultPlanningDeadline('btw_q4', 2026)).toBe('2027-01-31');
    expect(defaultPlanningDeadline('btw_q4', 2027)).toBe('2028-01-31');
    expect(defaultPlanningDeadline('btw_jaar', 2026)).toBe('2027-03-31');
    expect(defaultPlanningDeadline('jaarrekening', 2026)).toBe('2026-05-31');
    expect(defaultPlanningDeadline('deponering', 2026)).toBe('2026-12-31');
    expect(defaultPlanningDeadline('ib', 2026)).toBe('2027-05-01');
    expect(defaultPlanningDeadline('vpb', 2026)).toBe('2027-06-01');
  });

  it('berekent maanddeadlines als laatste dag van de volgende maand (ook bij schrikkeljaar)', () => {
    expect(defaultPlanningDeadline('btw_m01', 2027)).toBe('2027-02-28');
    expect(defaultPlanningDeadline('btw_m01', 2028)).toBe('2028-02-29');
    expect(defaultPlanningDeadline('btw_m02', 2027)).toBe('2027-03-31');
    expect(defaultPlanningDeadline('btw_m11', 2027)).toBe('2027-12-31');
    expect(defaultPlanningDeadline('btw_m12', 2027)).toBe('2028-01-31');
  });

  it('geeft een lege string voor onbekende typen of maandnummers', () => {
    expect(defaultPlanningDeadline('onbekend', 2027)).toBe('');
    expect(defaultPlanningDeadline('btw_m00', 2027)).toBe('');
    expect(defaultPlanningDeadline('btw_m13', 2027)).toBe('');
  });
});

describe('btwTypesForRegime', () => {
  it('levert de juiste type-set per regime', () => {
    expect(btwTypesForRegime('quarter')).toEqual(['btw_q1', 'btw_q2', 'btw_q3', 'btw_q4']);
    expect(btwTypesForRegime('month')).toHaveLength(12);
    expect(btwTypesForRegime('month')[0]).toBe('btw_m01');
    expect(btwTypesForRegime('month')[11]).toBe('btw_m12');
    expect(btwTypesForRegime('year')).toEqual(['btw_jaar']);
    expect(btwTypesForRegime('none')).toEqual([]);
    expect(isBtwPlanningType('btw_q4')).toBe(true);
    expect(isBtwPlanningType('btw_m12')).toBe(true);
    expect(isBtwPlanningType('jaarrekening')).toBe(false);
  });
});
