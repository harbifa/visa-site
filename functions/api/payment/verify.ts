// GET /api/payment/verify?id=<moyasar payment id>
// Server-side verification for the generic /payment page. The callback page must not trust
// `?status=paid&amount=…` from the URL — it asks this endpoint, which asks Moyasar.
import { paymentKeyProblem, type Env } from '../../_lib/env';
import { errorJson, isUuid, json } from '../../_lib/http';
import { MoyasarError, fetchPayment, moyasarConf } from '../../_lib/moyasar';

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const id = new URL(request.url).searchParams.get('id');
  if (!isUuid(id)) return errorJson('invalid_id', 400);
  const keyProblem = paymentKeyProblem(env, { requireEmail: false });
  if (keyProblem) return errorJson(keyProblem, 503);

  try {
    const p = await fetchPayment(moyasarConf(env), id);
    return json({
      ok: true,
      payment: {
        id: p.id,
        status: p.status,
        // For a captured payment the settled amount is `captured`, which can be less than `amount`.
        amount: (p.status === 'captured' && typeof p.captured === 'number' ? p.captured : p.amount) / 100,
        currency: p.currency,
        description: p.description ?? null,
        createdAt: p.created_at ?? null,
        customerName: p.metadata?.customer_name ?? null,
        serviceType: p.metadata?.service_type ?? null,
      },
    });
  } catch (err) {
    if (err instanceof MoyasarError && err.status === 404) return errorJson('not_found', 404);
    console.error('[payment/verify] failed', err instanceof Error ? err.message : err);
    return errorJson('verify_failed', 502);
  }
};
