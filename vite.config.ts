import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Public settings for the legacy /payment page. Cloudflare Pages does not pass dashboard "Text"
// variables to the build while wrangler.toml exists, so production values are derived here:
// a build of the production branch (CF_PAGES_BRANCH, set by Pages during builds) uses live mode
// with the PUBLISHABLE key (public by design; it is already in every page of the live site).
// Explicit VITE_* variables, if present, still win. Never put a secret key here.
const LIVE_PUBLISHABLE_KEY = 'pk_live_v7D39to8Fbi2SsEFQbE6tCre9bkc74eYJxkZ3GdP';
const isProductionBuild = process.env.CF_PAGES_BRANCH === (process.env.PRODUCTION_BRANCH || 'main');
const paymentEnv = process.env.VITE_PAYMENT_ENV || (isProductionBuild ? 'production' : '');
const publishableKey = process.env.VITE_MOYASAR_PUBLISHABLE_KEY || (isProductionBuild ? LIVE_PUBLISHABLE_KEY : '');

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  define: {
    ...(paymentEnv ? { 'import.meta.env.VITE_PAYMENT_ENV': JSON.stringify(paymentEnv) } : {}),
    ...(publishableKey ? { 'import.meta.env.VITE_MOYASAR_PUBLISHABLE_KEY': JSON.stringify(publishableKey) } : {}),
  },
  optimizeDeps: {
    exclude: ['lucide-react'],
  },
  // Local dev: `npx wrangler pages dev dist` serves /api on :8788; Vite proxies to it.
  server: {
    proxy: {
      '/api': 'http://127.0.0.1:8788',
    },
  },
});
