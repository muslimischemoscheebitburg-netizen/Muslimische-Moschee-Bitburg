// Cloudflare Workers entry point (used by `npx wrangler deploy` / Workers Builds).
// Routes /api/* to the shared API handler, serves static assets, and runs
// the every-minute Cron Trigger to deliver background Web Push prayer alerts.
import { onRequest } from '../functions/api/[[path]]';
import { dispatchScheduledPrayerPushes } from '../functions/api/webPush';

interface AssetsBinding {
  fetch(request: Request): Promise<Response>;
}

interface WorkerEnv {
  ASSETS: AssetsBinding;
  db?: Parameters<typeof onRequest>[0]['env']['db'];
  DB?: Parameters<typeof onRequest>[0]['env']['DB'];
  FILES?: Parameters<typeof onRequest>[0]['env']['FILES'];
  ADMIN_STEP1_PASSWORD?: string;
  ADMIN_STEP2_PASSWORD?: string;
  VAPID_PUBLIC_KEY?: string;
  VAPID_PRIVATE_KEY?: string;
  VAPID_SUBJECT?: string;
}

interface WorkerExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
      const segments = url.pathname.replace(/^\/api\/?/, '').split('/').filter(Boolean);
      return onRequest({
        request,
        env,
        params: { path: segments },
      });
    }
    return env.ASSETS.fetch(request);
  },

  async scheduled(_controller: unknown, env: WorkerEnv, ctx: WorkerExecutionContext): Promise<void> {
    ctx.waitUntil(
      dispatchScheduledPrayerPushes(env).catch((err) => {
        console.error('Scheduled prayer push failed:', err instanceof Error ? err.message : 'unknown');
      })
    );
  },
};
