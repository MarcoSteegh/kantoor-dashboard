// No DOM setup needed — all tested functions are pure.
// Config values are mocked via vi.mock in each test file.

// Ruis-demper: modules die `assets/config.ts` importeren starten direct een
// fetch naar /api/app-config.php, wat in jsdom faalt (ERR_INVALID_URL) en bij
// elk testbestand een "Config load mislukt"-stderr-ramp oplevert. De echte
// tests mocken de config zelf via vi.mock; hier dempen we alleen de console.
const origError = console.error;
console.error = (...args: unknown[]) => {
  if (String(args[0]).startsWith('Config load mislukt')) return;
  origError(...args);
};

// jsdom in deze vitest-setup levert geen werkend localStorage op (Node 22
// experimenteel en niet geactiveerd). De app gebruikt localStorage in meerdere
// modules, dus voorzien we een lichte in-memory stub voor alle tests.
const lsStore = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (key: string) => (lsStore.has(key) ? lsStore.get(key) : null),
    setItem: (key: string, value: string) => { lsStore.set(key, String(value)); },
    removeItem: (key: string) => { lsStore.delete(key); },
    clear: () => lsStore.clear(),
    key: (index: number) => Array.from(lsStore.keys())[index] ?? null,
    get length() { return lsStore.size; },
  },
});
