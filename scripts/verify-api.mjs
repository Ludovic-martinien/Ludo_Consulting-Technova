#!/usr/bin/env node
/**
 * Ludo_Consulting-TechNova — Script de vérification HTTP/CORS/Sécurité (lecture seule)
 *
 * Usage local :
 *   node scripts/verify-api.mjs http://127.0.0.1:3000
 *
 * Usage post-déploiement Cloud Run :
 *   node scripts/verify-api.mjs https://ludo-consulting-api-XXXXXXXXXX-ue.a.run.app https://ludoconsulting-technova.vercel.app
 */

const baseUrl = (process.argv[2] || 'http://127.0.0.1:3000').replace(/\/+$/, '');
const allowedOrigin = (process.argv[3] || 'https://ludoconsulting-technova.vercel.app').replace(/\/+$/, '');
const evilOrigin = 'https://evil-untrusted-origin.example';

let passed = 0;
let failed = 0;

function record(ok, label, detail = '') {
  if (ok) {
    passed += 1;
    console.log(`  [OK]   ${label}${detail ? ` — ${detail}` : ''}`);
  } else {
    failed += 1;
    console.error(`  [FAIL] ${label}${detail ? ` — ${detail}` : ''}`);
  }
}

async function req(path, options = {}) {
  const res = await fetch(`${baseUrl}${path}`, {
    redirect: 'manual',
    ...options,
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    // non-JSON response
  }
  return { status: res.status, headers: res.headers, text, json };
}

console.log(`Vérification API sur : ${baseUrl}`);
console.log(`Origine CORS testée  : ${allowedOrigin}\n`);

// 1. Santé & métadonnées
for (const ep of ['/api', '/api/health', '/health', '/api/app-version']) {
  const r = await req(ep);
  record(r.status === 200 && r.json !== null, `GET ${ep}`, `HTTP ${r.status}`);
}

const ready = await req('/api/health/ready');
record(
  ready.status === 200 && ready.json?.database?.ok === true,
  'GET /api/health/ready',
  `HTTP ${ready.status}, db=${ready.json?.database?.ok}, latency=${ready.json?.database?.latencyMs}ms, storage=${ready.json?.storage?.backend}, aiWorker=${ready.json?.aiWorkerMode}`
);

// 2. Catalogue public (PostgreSQL)
const home = await req('/api/public/home');
record(home.status === 200 && home.json !== null, 'GET /api/public/home', `HTTP ${home.status}`);

for (const ep of ['/api/public/courses', '/api/public/services', '/api/public/products']) {
  const r = await req(ep);
  const count = Array.isArray(r.json) ? r.json.length : Array.isArray(r.json?.items) ? r.json.items.length : 'n/a';
  record(r.status === 200, `GET ${ep}`, `HTTP ${r.status}, items=${count}`);
}

// 3. Routes protégées (doivent refuser sans token Firebase -> 401 JSON)
const protectedRoutes = [
  ['GET', '/api/me'],
  ['GET', '/api/me/dashboard'],
  ['GET', '/api/admin/overview'],
  ['GET', '/api/admin/payments'],
  ['GET', '/api/admin/ai-manager/overview'],
  ['GET', '/api/live/my-courses'],
  ['POST', '/api/live/sessions/1/recordings/upload-url'],
  ['GET', '/api/payments/1/proof-file'],
];
for (const [method, ep] of protectedRoutes) {
  const r = await req(ep, {
    method,
    headers: method === 'POST' ? { 'Content-Type': 'application/json' } : undefined,
    body: method === 'POST' ? '{}' : undefined,
  });
  record(r.status === 401 && r.json !== null, `${method} ${ep} (non authentifié)`, `HTTP ${r.status}`);
}

// 4. Webhook paiement (doit rejeter toute requête non signée -> 401 ou 503 si secret non configuré)
const whPay = await req('/api/webhooks/payment', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ event: 'payment.succeeded', reference: 'TEST-FAKE' }),
});
record(
  whPay.status === 401 || whPay.status === 503,
  'POST /api/webhooks/payment (sans signature)',
  `HTTP ${whPay.status}`
);

// 5. Webhook LiveKit (corps brut préservé -> doit rejeter -> 401 ou 503)
const whLk = await req('/api/live/webhooks/livekit', {
  method: 'POST',
  headers: { 'Content-Type': 'application/webhook+json' },
  body: JSON.stringify({ event: 'room_started' }),
});
record(
  whLk.status === 401 || whLk.status === 501 || whLk.status === 503,
  'POST /api/live/webhooks/livekit (sans signature)',
  `HTTP ${whLk.status}`
);

// 6. Cron IA (doit rejeter sans X-Cron-Secret -> 401 ou 503 si secret non configuré)
const cron = await req('/api/cron/ai-tick', { method: 'POST' });
record(
  cron.status === 401 || cron.status === 403 || cron.status === 503,
  'POST /api/cron/ai-tick (sans X-Cron-Secret)',
  `HTTP ${cron.status}`
);

// 7. Blocage accès direct aux répertoires privés
for (const p of ['/private_storage', '/private_storage/backups', '/drizzle', '/.env']) {
  const r = await req(p);
  record(r.status === 403, `GET ${p} (bloqué)`, `HTTP ${r.status}`);
}

// 8. CORS strict (l'origine malveillante ne doit JAMAIS recevoir Access-Control-Allow-Origin)
const corsEvil = await req('/api/health', {
  method: 'OPTIONS',
  headers: { Origin: evilOrigin, 'Access-Control-Request-Method': 'GET' },
});
record(
  corsEvil.headers.get('access-control-allow-origin') === null,
  'OPTIONS /api/health (origine non autorisée)',
  `ACAO=${corsEvil.headers.get('access-control-allow-origin')}`
);

const corsGood = await req('/api/health', {
  method: 'OPTIONS',
  headers: { Origin: allowedOrigin, 'Access-Control-Request-Method': 'GET' },
});
const goodAcao = corsGood.headers.get('access-control-allow-origin');
console.log(
  `  [INFO] OPTIONS /api/health (${allowedOrigin}) — HTTP ${corsGood.status}, ACAO=${goodAcao ?? 'null (normal si ALLOWED_ORIGINS vide en local)'}`
);

// 9. En-têtes de sécurité de base
const sec = await req('/api/health');
record(
  sec.headers.get('x-content-type-options') === 'nosniff',
  'Header X-Content-Type-Options: nosniff',
  sec.headers.get('x-content-type-options') || 'missing'
);

console.log(`\nRésultat : ${passed} réussis, ${failed} échecs.`);
process.exit(failed > 0 ? 1 : 0);
