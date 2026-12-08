import type { IncomingMessage, ServerResponse } from 'node:http';

/**
 * Lightweight Vercel fallback for `/api` routes when the frontend is deployed
 * without `VITE_API_BASE_URL` configured.
 * The full Express backend is hosted externally (Render or Google Cloud Run).
 * Returns a clean JSON 404 instead of rewriting `/api` to the React SPA HTML page.
 */
export default function handler(req: IncomingMessage, res: ServerResponse): void {
  const safePath =
    typeof req.url === 'string' ? req.url.split('?')[0].slice(0, 200) || '/api' : '/api';
  res.statusCode = 404;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(
    JSON.stringify({
      error: 'Endpoint API introuvable sur le domaine frontend Vercel.',
      code: 'API_HOSTED_ON_CLOUD_RUN',
      backendMode: 'external',
      method: req.method || 'GET',
      path: safePath,
      hint: 'L’API Express est hébergée sur un serveur backend externe (Render / Cloud Run). Configurez VITE_API_BASE_URL dans les variables d’environnement Vercel puis redéployez.',
    })
  );
}
