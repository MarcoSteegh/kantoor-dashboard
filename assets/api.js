import { API_BASE, debugMode } from './config.js';
import { store } from './store.js';

export async function apiRequest(method, url, body = null, retries = 2) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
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
      const data = await res.json();
      if (!data.ok) {
        const err = new Error(data.error || 'Verzoek mislukt');
        err.status = res.status;
        throw err;
      }
      return data;
    } catch (e) {
      clearTimeout(timeout);
      if (e.name === 'AbortError') {
        throw new Error('Verzoek duurde te lang (timeout)');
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
