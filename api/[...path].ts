import type { IncomingMessage, ServerResponse } from 'node:http';

/**
 * Lightweight Vercel fallback for `/api/*`.
 * The full Express backend runs on Google Cloud Run (Option A).
 * Returns a clean JSON 404 instead of plain-text NOT_FOUND or HTML.
 */
export default function handler(req: IncomingMessage, res: ServerResponse): void {
  const safePath = typeof req.url === 'string' ? req.url.split('?')[0] : '/api';
  res.statusCode = 404;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(
    JSON.stringify({
      error: 'Endpoint API introuvable sur le domaine frontend Vercel.',
      code: 'API_HOSTED_ON_CLOUD_RUN',
      method: req.method || 'GET',
      path: safePath,
      hint: 'L’API Express est hébergée sur Google Cloud Run. Configurez VITE_API_BASE_URL dans les variables d’environnement Vercel.',
    })
  );
}
