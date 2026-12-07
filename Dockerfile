# =============================================================================
# Ludo_Consulting-TechNova — Express 4 + WebSocket + SSE Backend (Cloud Run)
# Target GCP Project: festive-ray-517009-r3 | Region: us-east1
# Architecture: Vercel Frontend (React 19 + Vite 8) + Cloud Run Backend (Express 4)
# =============================================================================
FROM node:22-slim AS deps

WORKDIR /app

# Deterministic install: prefers `npm ci` when package-lock.json is committed,
# otherwise runs `npm install` (includes `tsx` for direct TypeScript ESM execution).
COPY package.json package-lock.json* ./
RUN if [ -f package-lock.json ]; then \
      npm ci --no-audit --no-fund --omit=optional; \
    else \
      npm install --no-audit --no-fund --omit=optional; \
    fi \
    && npm cache clean --force

FROM node:22-slim AS runtime

WORKDIR /app

# Safe, secret-free production defaults for Google Cloud Run.
# Override PRIVATE_STORAGE_BACKEND=gcs and inject secrets via Secret Manager (cloudrun-service.yaml).
ENV NODE_ENV=production \
    PORT=8080 \
    API_ONLY_MODE=true \
    AI_WORKER_MODE=cron_only \
    PRIVATE_STORAGE_BACKEND=postgres_blob \
    SASPAY_ENV=sandbox

# Copy installed node_modules (tsx, express, pg, drizzle-orm, ws, firebase-admin, zod, @google/genai)
COPY --from=deps /app/node_modules ./node_modules

# Copy backend entrypoint, TypeScript config, Firebase public config, and version manifest
COPY package.json tsconfig.json firebase-applet-config.json server.ts ./
COPY src ./src
COPY public/version.json ./public/version.json

# Copy bundled read-only catalog/resource files (backups & dev uploads excluded via .dockerignore)
COPY private_storage ./private_storage

# Ensure empty legacy subdirs exist with non-root ownership (all new uploads go to GCS or PostgreSQL)
RUN mkdir -p /app/private_storage/live_docs /app/private_storage/live_recordings /app/private_storage/payment_proofs \
    && chown -R node:node /app/private_storage

# Drop root privileges
USER node

EXPOSE 8080

# Fast container liveness check (Cloud Run also probes /api/health)
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 8080) + '/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

# Exec tsx directly so PID 1 receives SIGTERM for graceful Cloud Run connection draining
CMD ["./node_modules/.bin/tsx", "server.ts"]
