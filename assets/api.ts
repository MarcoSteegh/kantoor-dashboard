import { store } from './store.ts';
import { API_BASE } from './config.ts';

interface ApiResponse<T> {
  ok: boolean;
  data?: T;
  error?: string;
}

export async function callCustomer(
  phoneNumber: string,
  clientId?: number,
): Promise<{ callLogId?: number; status?: string }> {
  const body: Record<string, unknown> = { phone_number: phoneNumber };
  if (clientId) body.client_id = clientId;
  const result = await apiRequest<{ call_log_id?: number; status?: string }>(
    'POST',
    `${API_BASE}/api/call.php`,
    body,
  );
  return result.data || {};
}

export async function apiRequest<T = unknown>(
  method: string,
  url: string,
  body: Record<string, unknown> | null = null,
  retries = 2,
  timeoutMs = 15_000,
): Promise<ApiResponse<T>> {
  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const opts: RequestInit & { headers: Record<string, string> } = {
        method,
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      };
      if (store.csrfToken && !['GET', 'HEAD'].includes(method)) {
        opts.headers['X-CSRF-Token'] = store.csrfToken;
      }
      if (body) {
        opts.headers['Content-Type'] = 'application/json';
        opts.body = JSON.stringify(body);
      }
      const res = await fetch(url, opts);
      const text = await res.text();
      let data: ApiResponse<T>;
      try {
        data = JSON.parse(text);
      } catch {
        data = { ok: false, error: 'Ongeldig antwoord van server' };
      }
      if (!res.ok || !data.ok) {
        // 5xx is vaak tijdelijk: alleen opnieuw proberen bij idempotente
        // requests. Bij POST/PUT/DELETE kan de server de schrijfactie al
        // verwerkt hebben vóór de 500; opnieuw sturen geeft dan duplicaten.
        const retriable =
          res.status >= 500 && ['GET', 'HEAD'].includes(method.toUpperCase());
        const err = new Error(
          data.error || 'Serverfout (HTTP ' + res.status + ')',
        ) as Error & { noRetry?: boolean };
        err.noRetry = !retriable;
        throw err;
      }
      return data;
    } catch (e) {
      if ((e as Error).name === 'AbortError') {
        throw new Error('Verzoek duurde te lang (timeout)', { cause: e });
      }
      if ((e as Error & { noRetry?: boolean }).noRetry) {
        throw e;
      }
      if (
        (e as Error & { status?: number }).status &&
        (e as Error & { status: number }).status >= 400 &&
        (e as Error & { status: number }).status < 500
      ) {
        throw e;
      }
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
        continue;
      }
      throw e;
    } finally {
      clearTimeout(timeout);
    }
  }
  throw new Error('Verzoek mislukt (onbereikbaar)');
}
