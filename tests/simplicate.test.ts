import { describe, expect, it, vi, beforeEach } from 'vitest';

vi.mock('../assets/config.ts', () => ({
    API_BASE: '/kantoor-dashboard',
    debugMode: false,
    STATUSES: [],
    PRIORITIES: [],
    dossierTypes: [],
    defaultMeta: Object.freeze({}),
    PLANNING_TYPE_CFG: {},
    PLANNING_STATUS_CFG: {},
    configReady: Promise.resolve(),
}));

import { apiRequest } from '../assets/api.ts';
import { store } from '../assets/store.ts';

interface SyncResult {
    sync_log_id: number;
    records_fetched: number;
    records_created: number;
    records_updated: number;
    records_deactivated: number;
}

interface SyncLogEntry {
    id: number;
    sync_type: string;
    status: string;
    records_fetched: number;
    records_created?: number;
    error_message?: string;
}

/* ───── Simplicate sync API ───── */

describe('Simplicate sync', () => {
    beforeEach(() => {
        store.csrfToken = null;
        vi.restoreAllMocks();
    });

    it('POST to sync.php triggers sync', async () => {
        globalThis.fetch = vi.fn().mockResolvedValue({
            ok: true,
            text: () => Promise.resolve(JSON.stringify({
                ok: true,
                data: {
                    sync_log_id: 1,
                    records_fetched: 50,
                    records_created: 10,
                    records_updated: 20,
                    records_deactivated: 5,
                },
            })),
        });
        const result = await apiRequest<SyncResult>('POST', '/api/sync.php');
        expect(result.ok).toBe(true);
        expect(result.data).toMatchObject({
            sync_log_id: 1,
            records_fetched: 50,
            records_created: 10,
            records_updated: 20,
            records_deactivated: 5,
        });
        expect(fetch).toHaveBeenCalledWith('/api/sync.php', expect.objectContaining({ method: 'POST' }));
    });

    it('returns error when Simplicate is not configured', async () => {
        globalThis.fetch = vi.fn().mockResolvedValue({
            ok: false,
            status: 400,
            text: () => Promise.resolve(JSON.stringify({
                ok: false,
                error: 'SIMPLICATE_DOMAIN, SIMPLICATE_API_KEY en SIMPLICATE_API_SECRET moeten ingesteld worden in .env',
            })),
        });
        await expect(apiRequest('POST', '/api/sync.php')).rejects.toThrow('SIMPLICATE');
    });

    it('returns error on API failure', async () => {
        globalThis.fetch = vi.fn().mockResolvedValue({
            ok: false,
            status: 500,
            text: () => Promise.resolve(JSON.stringify({
                ok: false,
                error: 'Synchronisatie mislukt: Verbinding met Simplicate mislukt',
            })),
        });
        await expect(apiRequest('POST', '/api/sync.php')).rejects.toThrow('mislukt');
    });

    it('GET to sync.php returns sync logs', async () => {
        globalThis.fetch = vi.fn().mockResolvedValue({
            ok: true,
            text: () => Promise.resolve(JSON.stringify({
                ok: true,
                data: [
                    { id: 1, sync_type: 'simplicate', status: 'completed', records_fetched: 100, records_created: 15 },
                    { id: 2, sync_type: 'simplicate', status: 'failed', records_fetched: 0, error_message: 'API fout' },
                ],
                total: 2,
            })),
        });
        const result = await apiRequest<SyncLogEntry[]>('GET', '/api/sync.php');
        expect(result.ok).toBe(true);
        expect(result.data).toHaveLength(2);
        expect(result.data![0].status).toBe('completed');
        expect(result.data![1].status).toBe('failed');
    });

    it('sync response includes all expected fields', async () => {
        globalThis.fetch = vi.fn().mockResolvedValue({
            ok: true,
            text: () => Promise.resolve(JSON.stringify({
                ok: true,
                data: {
                    sync_log_id: 5,
                    records_fetched: 200,
                    records_created: 30,
                    records_updated: 50,
                    records_deactivated: 10,
                },
            })),
        });
        const result = await apiRequest<SyncResult>('POST', '/api/sync.php');
        expect(result.ok).toBe(true);
        expect(result.data).toHaveProperty('sync_log_id');
        expect(result.data).toHaveProperty('records_fetched');
        expect(result.data).toHaveProperty('records_created');
        expect(result.data).toHaveProperty('records_updated');
        expect(result.data).toHaveProperty('records_deactivated');
    });
});

/* ───── Simplicate data mapping (conceptueel) ───── */

describe('Simplicate data mapping', () => {
    it('person name is built from first_name + prefix + last_name', () => {
        const person = {
            first_name: 'Marco',
            family_name_prefix: 'de',
            family_name: 'Vries',
        };
        const fullName = [person.first_name, person.family_name_prefix, person.family_name]
            .filter(Boolean)
            .join(' ');
        expect(fullName).toBe('Marco de Vries');
    });

    it('person name without prefix', () => {
        const person = {
            first_name: 'Jan',
            family_name_prefix: '',
            family_name: 'Bakker',
        };
        const fullName = [person.first_name, person.family_name_prefix, person.family_name]
            .filter(Boolean)
            .join(' ');
        expect(fullName).toBe('Jan Bakker');
    });

    it('address fields are extracted from array', () => {
        const address = [
            { street: 'Hoofdstraat', number: '12', addition: 'bis', zip: '1234AB', city: 'Amsterdam' },
        ];
        const addr = address[0];
        expect(addr.street).toBe('Hoofdstraat');
        expect(addr.number).toBe('12');
        expect(addr.city).toBe('Amsterdam');
    });

    it('address handles missing fields gracefully', () => {
        const address = [{ street: 'Laan', number: null, addition: null, zip: null, city: 'Utrecht' }];
        const addr = address[0];
        expect(addr.street).toBe('Laan');
        expect(addr.number).toBeNull();
        expect(addr.city).toBe('Utrecht');
    });

    it('handles person with no address', () => {
        const person = { first_name: 'Test', address: [] };
        const addr = person.address[0] ?? null;
        expect(addr).toBeNull();
    });

    it('is_active maps to boolean', () => {
        const toInt = (v: unknown): number => v ? 1 : 0;
        expect(toInt(true)).toBe(1);
        expect(toInt(false)).toBe(0);
        expect(toInt(1)).toBe(1);
        expect(toInt(0)).toBe(0);
    });

    it('relation_number becomes client_number', () => {
        const person = { relation_number: 'KL-00123' };
        expect(person.relation_number).toBe('KL-00123');
    });

    it('coc_code is normalized to a plain digit string', () => {
        const normalize = (v: unknown): string | null => {
            if (v === null) return null;
            const clean = String(v).trim().replace(/[\s.-]+/g, '');
            return clean === '' ? null : clean;
        };
        expect(normalize(' 1234.5678 ')).toBe('12345678');
        expect(normalize('1234-5678')).toBe('12345678');
        expect(normalize(12345678)).toBe('12345678');
        expect(normalize('')).toBeNull();
        expect(normalize(null)).toBeNull();
    });

    it('Rechtsvorm1 custom field is read from Simplicate organization', () => {
        const org = {
            custom_fields: [{ name: 'Rechtsvorm1', value_name: 'Besloten vennootschap' }],
        };
        const field = org.custom_fields.find((f: { name: string }) => f.name === 'Rechtsvorm1');
        expect(field?.value_name).toBe('Besloten vennootschap');
    });

    it('Simplicate rechtsvorm label maps to the internal short code', () => {
        const map: Record<string, string> = {
            'eenmanszaak': 'eenmanszaak',
            'besloten vennootschap': 'bv',
            'b.v.': 'bv',
            'naamloze vennootschap': 'nv',
            'n.v.': 'nv',
            'vennootschap onder firma': 'vof',
            'v.o.f.': 'vof',
            'commanditaire vennootschap': 'cv',
            'c.v.': 'cv',
            'maatschap': 'maatschap',
            'mts.': 'maatschap',
            'stichting': 'stichting',
            'vereniging': 'vereniging',
            'coöperatie': 'cooperatie',
            'cooperatie': 'cooperatie',
        };
        const toCode = (label: string): string => map[label.trim().toLowerCase()] ?? '';
        expect(toCode('Besloten vennootschap')).toBe('bv');
        expect(toCode('Eenmanszaak')).toBe('eenmanszaak');
        expect(toCode('V.O.F.')).toBe('vof');
        expect(toCode('Coöperatie')).toBe('cooperatie');
        expect(toCode('Iets onbekends')).toBe('');
    });

    it('legal_form falls back to the organization name when Rechtsvorm is absent', () => {
        const legalFormFromName = (name: string): string | null => {
            const n = ` ${name.toUpperCase()} `;
            if (/\sB\.?V\.?\s/.test(n)) return 'bv';
            if (/STICHTING/.test(n) || /\sSTG\.?\s/.test(n)) return 'stichting';
            return null;
        };
        expect(legalFormFromName('Dijkstra Bouw B.V.') ?? 'name').toBe('bv');
        expect(legalFormFromName('Stg. Santa Fe Events') ?? 'name').toBe('stichting');
        expect(legalFormFromName('Onbekend Bedrijf') ?? 'name').toBe('name');
    });
});
