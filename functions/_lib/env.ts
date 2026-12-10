export interface Env {
  DB: D1Database;
  /** Moyasar secret key (sk_test_… or sk_live_…). Server-only. */
  MOYASAR_SECRET_KEY: string;
  /** Optional override of the Moyasar API base URL. Only for local mock testing; leave unset in production. */
  MOYASAR_API_URL?: string;
  /** Resend API key. If missing, bookings still work but no emails are sent. */
  RESEND_API_KEY?: string;
  /** e.g. "Shawamek Immigration <booking@shawmekimmigration.com>" */
  EMAIL_FROM?: string;
  /** Staff recipients, comma-separated. */
  STAFF_EMAIL?: string;
  /** Public site origin used for Moyasar redirect/callback URLs, e.g. https://shawmekimmigration.com */
  SITE_URL?: string;
  /** Required: "live" (Production, sk_live_ key) or "test" (Preview / local, sk_test_ key). */
  PAYMENT_MODE?: string;
  /** Set in wrangler.toml per Pages environment ("production" / "preview"); "local" in .dev.vars. */
  DEPLOY_ENV?: string;
}

/**
 * Returns an error code if payments must not run here. The expected payment tier comes from the
 * Pages environment itself (DEPLOY_ENV in wrangler.toml), not from the hostname or a secret, so the
 * custom domain and the <project>.pages.dev alias (same production deployment and database) behave
 * the same:
 *  - production: PAYMENT_MODE=live + sk_live_ key (+ email settings for bookings, so staff always
 *    hear about paid bookings);
 *  - preview / local: PAYMENT_MODE=test + sk_test_ key.
 * Any other combination refuses payments.
 */
export const paymentKeyProblem = (env: Env, opts: { requireEmail?: boolean } = {}): string | null => {
  const key = env.MOYASAR_SECRET_KEY || '';
  const deploy = env.DEPLOY_ENV;
  if (deploy === 'production') {
    if (env.PAYMENT_MODE !== 'live' || !key.startsWith('sk_live_')) return 'payment_not_configured';
    if (opts.requireEmail !== false && (!env.RESEND_API_KEY || !env.EMAIL_FROM || !env.STAFF_EMAIL?.trim())) {
      return 'payment_not_configured';
    }
    return null;
  }
  if (deploy === 'preview' || deploy === 'local') {
    return env.PAYMENT_MODE === 'test' && key.startsWith('sk_test_') ? null : 'payment_not_configured';
  }
  return 'payment_not_configured';
};

export type Ctx = EventContext<Env, string, Record<string, unknown>>;
