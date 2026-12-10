// Minimal Moyasar REST client (server-side only; uses the secret key).
const DEFAULT_API = 'https://api.moyasar.com/v1';

/** Secret key + optional API base override (MOYASAR_API_URL, used only for local mock testing). */
export interface MoyasarConf {
  secretKey: string;
  apiUrl?: string;
}

// The override is honoured ONLY for a local mock (http://localhost or 127.0.0.1), so a misconfigured
// production variable can never send the secret key to another host.
const LOCAL_API_RE = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i;

export const moyasarConf = (env: { MOYASAR_SECRET_KEY: string; MOYASAR_API_URL?: string }): MoyasarConf => {
  let apiUrl: string | undefined;
  if (env.MOYASAR_API_URL) {
    if (LOCAL_API_RE.test(env.MOYASAR_API_URL)) apiUrl = env.MOYASAR_API_URL;
    else console.error('[moyasar] ignoring non-local MOYASAR_API_URL override');
  }
  return { secretKey: env.MOYASAR_SECRET_KEY, apiUrl };
};

export interface MoyasarInvoicePayment {
  id: string;
  status: string;
  amount: number;
  currency: string;
}

export interface MoyasarInvoice {
  id: string;
  status: 'initiated' | 'paid' | 'failed' | 'refunded' | 'canceled' | 'on_hold' | 'expired' | 'voided' | string;
  amount: number;
  currency: string;
  url: string;
  payments?: MoyasarInvoicePayment[];
  metadata?: Record<string, string> | null;
}

export interface MoyasarPayment {
  id: string;
  status: string;
  amount: number;
  /** Captured amount (halalas); relevant for `captured` payments. */
  captured?: number;
  currency: string;
  description?: string | null;
  created_at?: string;
  invoice_id?: string | null;
  metadata?: Record<string, string> | null;
}

export class MoyasarError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/** Every Moyasar call has a deadline so one slow request cannot stall a whole request handler. */
const REQUEST_TIMEOUT_MS = 8_000;

const authHeader = (secretKey: string) => 'Basic ' + btoa(`${secretKey}:`);

const request = async <T>(conf: MoyasarConf, path: string, init: RequestInit = {}): Promise<T> => {
  const { secretKey } = conf;
  if (!secretKey) throw new MoyasarError(500, 'MOYASAR_SECRET_KEY is not configured');
  const res = await fetch(`${(conf.apiUrl || DEFAULT_API).replace(/\/+$/, '')}${path}`, {
    ...init,
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    headers: {
      Authorization: authHeader(secretKey),
      Accept: 'application/json',
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
    },
  });
  if (!res.ok) {
    let message = res.statusText;
    try {
      const body = (await res.json()) as { message?: string; type?: string };
      message = body.message || body.type || message;
    } catch {
      /* ignore */
    }
    throw new MoyasarError(res.status, `Moyasar ${res.status}: ${message}`);
  }
  return (await res.json()) as T;
};

export const createInvoice = (
  conf: MoyasarConf,
  input: {
    amount: number;
    currency: string;
    description: string;
    callback_url: string;
    success_url: string;
    back_url: string;
    expired_at: string;
    metadata?: Record<string, string>;
  },
) => request<MoyasarInvoice>(conf, '/invoices', { method: 'POST', body: JSON.stringify(input) });

export const fetchInvoice = (conf: MoyasarConf, id: string) =>
  request<MoyasarInvoice>(conf, `/invoices/${encodeURIComponent(id)}`);

/** Make an unpaid invoice unpayable (PUT /v1/invoices/:id/cancel). Throws if Moyasar refuses. */
export const cancelInvoice = (conf: MoyasarConf, id: string) =>
  request<MoyasarInvoice>(conf, `/invoices/${encodeURIComponent(id)}/cancel`, { method: 'PUT' });

export const fetchPayment = (conf: MoyasarConf, id: string) =>
  request<MoyasarPayment>(conf, `/payments/${encodeURIComponent(id)}`);
