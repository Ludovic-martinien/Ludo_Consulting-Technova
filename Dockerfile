# =============================================================================
# Ludo_Consulting-TechNova — Express 4 + WebSocket + SSE Backend (Cloud Run)
# Architecture: Option A (Vercel Frontend + Google Cloud Run Backend + Cloud SQL)
# =============================================================================
FROM node:22-slim AS deps

WORKDIR /app

# Install production + runtime TS runner dependencies deterministically
COPY package.json ./
RUN npm install --no-audit --no-fund --omit=optional \
    && npm cache clean --force

FROM node:22-slim AS runtime

WORKDIR /app

ENV NODE_ENV=production \
    PORT=8080 \
    API_ONLY_MODE=true \
    AI_WORKER_MODE=in_process \
    PRIVATE_STORAGE_BACKEND=postgres_blob

# Copy installed node_modules (includes tsx, express, pg, drizzle-orm, ws, firebase-admin)
COPY --from=deps /app/node_modules ./node_modules

# Copy backend entrypoint, shared TypeScript modules, Firebase public config, and version manifest
COPY package.json tsconfig.json firebase-applet-config.json server.ts ./
COPY src ./src
COPY public/version.json ./public/version.json

# Copy bundled read-only catalog/resource assets (backups are excluded via .dockerignore)
COPY private_storage ./private_storage

# Ensure writable runtime subdirs for legacy live docs/recordings if GCS is not enabled yet
RUN mkdir -p /app/private_storage/live_docs /app/private_storage/live_recordings \
    && chown -R node:node /app/private_storage

USER node

EXPOSE 8080

# Fast container liveness check (Cloud Run also configures HTTP probes on /api/health & /api/health/ready)
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 8080) + '/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

# Run tsx directly so PID 1 receives SIGTERM for graceful Cloud Run shutdown
CMD ["./node_modules/.bin/tsx", "server.ts"]
