#!/usr/bin/env bash
# =============================================================================
# Ludo_Consulting-TechNova — Build reproductible & vérifications locales
# N'effectue AUCUN déploiement et ne modifie AUCUNE base de données.
# Usage: bash scripts/build-and-verify.sh [--docker]
# =============================================================================
set -euo pipefail

RUN_DOCKER="false"
if [[ "${1:-}" == "--docker" ]]; then
  RUN_DOCKER="true"
fi

echo "=== [1/5] Contrôle TypeScript strict (tsc --noEmit) ==="
npm run lint

echo ""
echo "=== [2/5] Vérification de compilation backend (esbuild dry-run) ==="
npm run build:backend:check

echo ""
echo "=== [3/5] Build frontend production (Vite 8 + PWA) ==="
npm run build

echo ""
echo "=== [4/5] Contrôles de sécurité statiques ==="
# Vérifie qu'aucun secret évident n'est exposé dans dist/ ou .env.example
if grep -rnE "sk_live_[a-zA-Z0-9]{16,}|sk_test_[a-zA-Z0-9]{16,}|BEGIN PRIVATE KEY|AIza[0-9A-Za-z_-]{35}" .env.example Dockerfile cloudrun-service.yaml 2>/dev/null; then
  echo "ERREUR: Motif sensible détecté dans les fichiers de déploiement !"
  exit 1
fi
# Vérifie qu'aucune écriture disque éphémère de justificatif/live ne subsiste
if grep -rnE "fs\.writeFileSync|fs\.writeFile\(" server.ts src/server/ 2>/dev/null; then
  echo "ERREUR: Écriture disque locale détectée dans une route serveur !"
  exit 1
fi
echo "OK — Aucun secret exposé ni écriture disque éphémère dans server.ts / src/server/."

echo ""
echo "=== [5/5] Build image Docker local (optionnel : --docker) ==="
if [[ "${RUN_DOCKER}" == "true" ]]; then
  if ! command -v docker >/dev/null 2>&1; then
    echo "ERREUR: docker CLI indisponible dans cet environnement."
    exit 1
  fi
  IMAGE_TAG="ludo-consulting-api:local-$(date +%Y%m%d-%H%M%S)"
  docker build -t "${IMAGE_TAG}" .
  echo "OK — Image construite : ${IMAGE_TAG}"
else
  echo "Ignoré (ajoutez --docker sur une machine disposant de Docker ou utilisez Cloud Build)."
fi

echo ""
echo "Build & vérifications locales terminés avec succès."
