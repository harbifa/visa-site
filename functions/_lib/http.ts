export const json = (data: unknown, status = 200, extraHeaders: Record<string, string> = {}): Response =>
  new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...extraHeaders,
    },
  });

export const errorJson = (code: string, status: number, message?: string): Response =>
  json({ ok: false, error: code, ...(message ? { message } : {}) }, status);

/** Read a JSON body with a hard size cap. Returns null on invalid/oversized body. */
export const readJsonBody = async (request: Request, maxBytes = 10_000): Promise<unknown | null> => {
  const contentType = request.headers.get('Content-Type') || '';
  if (!contentType.toLowerCase().includes('application/json')) return null;
  const declared = Number(request.headers.get('Content-Length') || '0');
  if (declared > maxBytes) return null;
  if (!request.body) return null;
  // Read the stream with a byte cap so an oversized body is rejected without buffering it all.
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    chunks.push(value);
  }
  const buf = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) {
    buf.set(c, off);
    off += c.byteLength;
  }
  try {
    return JSON.parse(new TextDecoder().decode(buf));
  } catch {
    return null;
  }
};

export const isUuid = (value: string | null | undefined): value is string =>
  !!value && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

export const siteOrigin = (env: { SITE_URL?: string }, request: Request): string =>
  (env.SITE_URL || new URL(request.url).origin).replace(/\/+$/, '');
