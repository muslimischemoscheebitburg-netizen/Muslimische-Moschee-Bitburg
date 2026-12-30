// Cloudflare Workers entry point (used by `npx wrangler deploy` / Workers Builds).
// Routes /api/* to the shared API handler and serves the built React app from static assets.
import { onRequest } from '../functions/api/[[path]]';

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
};
