// No DOM setup needed — all tested functions are pure.
// Config values are mocked via vi.mock in each test file.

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
