#!/usr/bin/env bash
# =============================================================================
# Ludo_Consulting-TechNova — Audit Google Cloud EN LECTURE SEULE
# Ne crée, ne modifie et ne supprime AUCUNE ressource.
# Exécuter dans Google Cloud Shell : bash scripts/check-gcp-prereqs.sh
# =============================================================================
set -euo pipefail

PROJECT_ID="festive-ray-517009-r3"
REGION="us-east1"
SQL_INSTANCE="ludo-consulting-technova"
AR_REPO="ludo-consulting"
GCS_BUCKET="ludo-consulting-private-${PROJECT_ID}"
SA_EMAIL="ludo-cloudrun-sa@${PROJECT_ID}.iam.gserviceaccount.com"

echo "================================================================"
echo " AUDIT GOOGLE CLOUD (LECTURE SEULE) — ${PROJECT_ID} (${REGION})"
echo "================================================================"

echo ""
echo "[1/7] Compte actif & projet cible"
gcloud auth list --filter=status:ACTIVE --format="value(account)"
gcloud config set project "${PROJECT_ID}" >/dev/null
gcloud projects describe "${PROJECT_ID}" --format="table(projectId,projectNumber,name,lifecycleState)"

echo ""
echo "[2/7] État de la facturation"
gcloud billing projects describe "${PROJECT_ID}" --format="table(billingEnabled,billingAccountName)" || echo "WARN: Impossible de lire la facturation (droit billing.resourceAssociations.get requis)."

echo ""
echo "[3/7] État des API Google Cloud requises"
REQUIRED_APIS=(
  "run.googleapis.com"
  "sqladmin.googleapis.com"
  "cloudbuild.googleapis.com"
  "artifactregistry.googleapis.com"
  "secretmanager.googleapis.com"
  "storage.googleapis.com"
  "iamcredentials.googleapis.com"
  "cloudscheduler.googleapis.com"
)
ENABLED_APIS="$(gcloud services list --enabled --project="${PROJECT_ID}" --format="value(config.name)")"
for api in "${REQUIRED_APIS[@]}"; do
  if echo "${ENABLED_APIS}" | grep -qx "${api}"; then
    printf "  [OK]       %s\n" "${api}"
  else
    printf "  [DÉSACTIVÉ] %s\n" "${api}"
  fi
done

echo ""
echo "[4/7] Instance Cloud SQL PostgreSQL (${SQL_INSTANCE})"
if gcloud sql instances describe "${SQL_INSTANCE}" --project="${PROJECT_ID}" \
  --format="table(name,region,databaseVersion,state,connectionName,settings.tier,ipAddresses[0].ipAddress)" 2>/dev/null; then
  echo "  -> Bases de données existantes :"
  gcloud sql databases list --instance="${SQL_INSTANCE}" --project="${PROJECT_ID}" --format="table(name,charset,collation)"
  echo "  -> Utilisateurs existants :"
  gcloud sql users list --instance="${SQL_INSTANCE}" --project="${PROJECT_ID}" --format="table(name,type,host)"
else
  echo "  [ABSENT ou API sqladmin désactivée] Instance ${SQL_INSTANCE} introuvable dans ${PROJECT_ID}."
fi

echo ""
echo "[5/7] Bucket Google Cloud Storage privé (${GCS_BUCKET})"
if gcloud storage buckets describe "gs://${GCS_BUCKET}" --project="${PROJECT_ID}" \
  --format="table(name,location,storageClass,public_access_prevention,uniform_bucket_level_access)" 2>/dev/null; then
  :
else
  echo "  [ABSENT] Bucket gs://${GCS_BUCKET} non encore créé (liste des buckets existants) :"
  gcloud storage buckets list --project="${PROJECT_ID}" --format="table(name,location)" || true
fi

echo ""
echo "[6/7] Dépôt Artifact Registry (${AR_REPO} / ${REGION})"
gcloud artifacts repositories describe "${AR_REPO}" --location="${REGION}" --project="${PROJECT_ID}" \
  --format="table(name,format,mode)" 2>/dev/null || echo "  [ABSENT] Dépôt ${AR_REPO} non encore créé."

echo ""
echo "[7/7] Compte de service Cloud Run (${SA_EMAIL}) & rôles IAM"
if gcloud iam service-accounts describe "${SA_EMAIL}" --project="${PROJECT_ID}" --format="table(email,disabled)" 2>/dev/null; then
  gcloud projects get-iam-policy "${PROJECT_ID}" \
    --flatten="bindings[].members" \
    --filter="bindings.members:serviceAccount:${SA_EMAIL}" \
    --format="table(bindings.role)"
else
  echo "  [ABSENT] Compte de service ${SA_EMAIL} non encore créé."
fi

echo ""
echo "Audit terminé. Aucune ressource n'a été créée ou modifiée."
