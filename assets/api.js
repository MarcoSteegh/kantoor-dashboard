import { store } from './store.js';

/**
 * @template T
 * @param {string} method
 * @param {string} url
 * @param {Object|null} [body]
 * @param {number} [retries]
 * @returns {Promise<{ok: boolean, data?: T, error?: string}>}
 */
export async function apiRequest(method, url, body = null, retries = 2) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      /** @type {RequestInit & {headers: Record<string,string>}} */
      const opts = { method, headers: { 'Accept': 'application/json' }, signal: controller.signal };
      if (store.csrfToken && !['GET', 'HEAD'].includes(method)) {
        opts.headers['X-CSRF-Token'] = store.csrfToken;
      }
      if (body) {
        opts.headers['Content-Type'] = 'application/json';
        opts.body = JSON.stringify(body);
      }
      const res = await fetch(url, opts);
      clearTimeout(timeout);
      /** @type {{ok: boolean, data?: T, error?: string}} */
      const data = await res.json();
      if (!data.ok) {
        const err = /** @type {Error & {status?: number}} */ (new Error(data.error || 'Verzoek mislukt'));
        err.status = res.status;
        throw err;
      }
      return data;
    } catch (e) {
      clearTimeout(timeout);
      if (e.name === 'AbortError') {
        throw new Error('Verzoek duurde te lang (timeout)', { cause: e });
      }
      if (e.status && e.status >= 400 && e.status < 500) {
        throw e;
      }
      if (attempt < retries) {
        await new Promise(r => setTimeout(r, 1000 * (attempt + 1)));
        continue;
      }
      throw e;
    }
  }
}
