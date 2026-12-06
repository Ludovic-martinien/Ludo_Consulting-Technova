import type { IncomingMessage, ServerResponse } from 'node:http';

/**
 * Lightweight Vercel fallback for exact `GET/POST/... /api`.
 * The full Express backend runs on Google Cloud Run (Option A).
 * Returns a clean JSON 404 instead of rewriting `/api` to the React SPA HTML page.
 */
export default function handler(req: IncomingMessage, res: ServerResponse): void {
  res.statusCode = 404;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(
    JSON.stringify({
      error: 'Endpoint API introuvable sur le domaine frontend Vercel.',
      code: 'API_HOSTED_ON_CLOUD_RUN',
      method: req.method || 'GET',
      path: '/api',
      hint: 'L’API Express est hébergée sur Google Cloud Run. Configurez VITE_API_BASE_URL dans les variables d’environnement Vercel.',
    })
  );
}
