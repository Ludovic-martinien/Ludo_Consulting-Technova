# Guide de Déploiement — Ludo_Consulting-TechNova (Vercel + Google Cloud Run)

Architecture validée (**Option A**) :
- **Frontend** : React 19 + TypeScript + Vite 8 + Tailwind CSS v4 → **Vercel** (`https://ludoconsulting-technova.vercel.app`)
- **Backend** : Node.js 22 + Express 4 + WebSocket + SSE → **Google Cloud Run** (`us-east1`)
- **Base de données** : PostgreSQL + Drizzle ORM (69 tables) → **Google Cloud SQL** (`festive-ray-517009-r3:us-east1:ludo-consulting-technova`)
- **Stockage fichiers privés** : **Google Cloud Storage** (bucket privé + URLs signées V4 pour les vidéos volumineuses jusqu’à 500 Mo)
- **Authentification** : **Firebase Authentication** (projet distinct `ludo-consulting-technova`, vérification des jetons RS256 par clés publiques Google — aucune clé privée Firebase requise côté serveur)
- **Secrets** : **Google Secret Manager** (aucun secret dans GitHub, `.env.example` ou l’image Docker)
- **Worker IA asynchrone** : **Cloud Scheduler** → `POST /api/cron/ai-tick` (`AI_WORKER_MODE=cron_only` + verrou PostgreSQL `pg_try_advisory_lock`)

---

## 0. Identifiants de référence

| Service | Paramètre | Valeur |
|---|---|---|
| Google Cloud | Nom | `Ludo-Consulting-TechNova` |
| Google Cloud | Project ID | `festive-ray-517009-r3` |
| Google Cloud | Project Number | `194757022023` |
| Google Cloud | Région cible | `us-east1` |
| Cloud SQL | Instance ID | `ludo-consulting-technova` *(ne PAS en créer une seconde)* |
| Cloud SQL | Connection Name | `festive-ray-517009-r3:us-east1:ludo-consulting-technova` |
| Firebase | Project ID *(distinct)* | `ludo-consulting-technova` |
| Firebase | Project Number / Sender ID | `895756261550` |
| Firebase | Auth Domain | `ludo-consulting-technova.firebaseapp.com` |
| Firebase | Storage Bucket | `ludo-consulting-technova.firebasestorage.app` |
| Firebase | Web App ID | `1:895756261550:web:7c5f93924131908fd4b53f` |
| Vercel | Domaine production | `https://ludoconsulting-technova.vercel.app` |
| Admin bootstrap | Email vérifié Google | `lichtensteinerleroitelet@gmail.com` |

> **Remarque importante** : Les étapes 2 à 9 ci-dessous créent ou modifient des ressources cloud. **Ne les exécutez qu’après avoir vérifié l’étape 1 (lecture seule).**

---

## 1. Audit Google Cloud en lecture seule (aucune création)

Ouvrez **Google Cloud Console** → cliquez sur l’icône **Cloud Shell** (`>_` en haut à droite), puis exécutez :

```bash
export PROJECT_ID="festive-ray-517009-r3"
export REGION="us-east1"
export SQL_INSTANCE="ludo-consulting-technova"

gcloud config set project "$PROJECT_ID"
```

Si vous avez cloné le dépôt dans Cloud Shell, lancez directement :

```bash
bash scripts/check-gcp-prereqs.sh
```

Sinon, copiez-collez ces 4 commandes (100 % lecture seule) :

```bash
# 1. Facturation & APIs activées
gcloud billing projects describe "$PROJECT_ID" --format="table(billingEnabled,billingAccountName)"
gcloud services list --enabled --project="$PROJECT_ID" --format="value(config.name)" | sort

# 2. Vérifier que l'instance Cloud SQL existe et appartient à festive-ray-517009-r3
gcloud sql instances describe "$SQL_INSTANCE" --project="$PROJECT_ID" \
  --format="table(name,region,databaseVersion,state,connectionName,settings.tier)"

# 3. Lister les bases et utilisateurs existants (notez les noms exacts !)
gcloud sql databases list --instance="$SQL_INSTANCE" --project="$PROJECT_ID"
gcloud sql users list --instance="$SQL_INSTANCE" --project="$PROJECT_ID"

# 4. Lister les buckets GCS et dépôts Artifact Registry existants
gcloud storage buckets list --project="$PROJECT_ID"
gcloud artifacts repositories list --location="$REGION" --project="$PROJECT_ID"
```

Notez soigneusement :
- `SQL_DB_NAME` (nom exact de votre base PostgreSQL)
- `SQL_USER` (utilisateur applicatif PostgreSQL)
- `connectionName` (doit être `festive-ray-517009-r3:us-east1:ludo-consulting-technova`)

---

## 2. Activation des API Google Cloud requises

*Où cliquer (alternative graphique) : Console GCP → **API et services** → **Bibliothèque**.*

Via Cloud Shell :

```bash
gcloud services enable \
  run.googleapis.com \
  sqladmin.googleapis.com \
  cloudbuild.googleapis.com \
  artifactregistry.googleapis.com \
  secretmanager.googleapis.com \
  storage.googleapis.com \
  iamcredentials.googleapis.com \
  cloudscheduler.googleapis.com \
  --project="festive-ray-517009-r3"
```

*(Note : `iamcredentials.googleapis.com` est indispensable pour signer les URLs V4 de transfert direct des vidéos Live Class vers GCS sans stocker de clé privée JSON.)*

---

## 3. Compte de service Cloud Run & autorisations IAM minimales

```bash
export PROJECT_ID="festive-ray-517009-r3"
export SA_NAME="ludo-cloudrun-sa"
export SA_EMAIL="${SA_NAME}@${PROJECT_ID}.iam.gserviceaccount.com"

# Créer le compte de service dédié (ignorer si déjà existant)
gcloud iam service-accounts create "$SA_NAME" \
  --display-name="Ludo Consulting Cloud Run Runtime" \
  --project="$PROJECT_ID"

# 1. Connexion sécurisée à Cloud SQL via socket Unix
gcloud projects add-iam-policy-binding "$PROJECT_ID" \
  --member="serviceAccount:${SA_EMAIL}" \
  --role="roles/cloudsql.client"

# 2. Lecture des secrets dans Secret Manager
gcloud projects add-iam-policy-binding "$PROJECT_ID" \
  --member="serviceAccount:${SA_EMAIL}" \
  --role="roles/secretmanager.secretAccessor"

# 3. Lecture / écriture / suppression des fichiers privés dans GCS
gcloud projects add-iam-policy-binding "$PROJECT_ID" \
  --member="serviceAccount:${SA_EMAIL}" \
  --role="roles/storage.objectUser"

# 4. Écriture des journaux applicatifs dans Cloud Logging
gcloud projects add-iam-policy-binding "$PROJECT_ID" \
  --member="serviceAccount:${SA_EMAIL}" \
  --role="roles/logging.logWriter"

# 5. Signature d'URLs V4 GCS (IAM signBlob) pour les vidéos volumineuses sans clé JSON
gcloud iam service-accounts add-iam-policy-binding "$SA_EMAIL" \
  --member="serviceAccount:${SA_EMAIL}" \
  --role="roles/iam.serviceAccountTokenCreator" \
  --project="$PROJECT_ID"
```

---

## 4. Bucket Google Cloud Storage privé + CORS pour URLs signées

```bash
export PROJECT_ID="festive-ray-517009-r3"
export REGION="us-east1"
export GCS_BUCKET="ludo-consulting-private-${PROJECT_ID}"
export SA_EMAIL="ludo-cloudrun-sa@${PROJECT_ID}.iam.gserviceaccount.com"

# Créer le bucket privé dans la même région que Cloud Run (accès public STRICTEMENT bloqué)
gcloud storage buckets create "gs://${GCS_BUCKET}" \
  --project="$PROJECT_ID" \
  --location="$REGION" \
  --default-storage-class=STANDARD \
  --uniform-bucket-level-access \
  --public-access-prevention

# Donner l'accès uniquement au compte de service Cloud Run
gcloud storage buckets add-iam-policy-binding "gs://${GCS_BUCKET}" \
  --member="serviceAccount:${SA_EMAIL}" \
  --role="roles/storage.objectUser"

# Configurer CORS pour permettre le téléversement direct PUT depuis le frontend Vercel
cat <<'EOF' > /tmp/gcs-cors.json
[
  {
    "origin": ["https://ludoconsulting-technova.vercel.app"],
    "method": ["PUT", "GET", "HEAD", "OPTIONS"],
    "responseHeader": ["Content-Type", "Content-Length", "Content-Range", "ETag", "x-goog-resumable"],
    "maxAgeSeconds": 3600
  }
]
EOF

gcloud storage buckets update "gs://${GCS_BUCKET}" --cors-file=/tmp/gcs-cors.json
rm -f /tmp/gcs-cors.json
```

---

## 5. Secrets dans Google Secret Manager (zéro secret en clair dans le code)

```bash
export PROJECT_ID="festive-ray-517009-r3"

# Helper interactif (remplacez la valeur demandée, ne la mettez pas dans l'historique bash)
read -rs -p "Mot de passe PostgreSQL (SQL_USER): " SQL_PW && echo
printf "%s" "$SQL_PW" | gcloud secrets create ludo-sql-password --data-file=- --replication-policy="automatic" --project="$PROJECT_ID"
unset SQL_PW

# Générer des secrets cryptographiques forts (64 hex chars = 256 bits)
openssl rand -hex 32 | tr -d '\n' | gcloud secrets create ludo-download-token-secret --data-file=- --replication-policy="automatic" --project="$PROJECT_ID"
openssl rand -hex 32 | tr -d '\n' | gcloud secrets create ludo-live-token-secret --data-file=- --replication-policy="automatic" --project="$PROJECT_ID"
openssl rand -hex 32 | tr -d '\n' | gcloud secrets create ludo-cron-secret --data-file=- --replication-policy="automatic" --project="$PROJECT_ID"

# (Optionnel) Clé serveur Gemini pour LUDO AI MANAGER
# read -rs -p "GEMINI_API_KEY: " GEM_KEY && echo
# printf "%s" "$GEM_KEY" | gcloud secrets create ludo-gemini-api-key --data-file=- --replication-policy="automatic" --project="$PROJECT_ID"
# unset GEM_KEY
```

> Pour mettre à jour un secret déjà existant, utilisez `gcloud secrets versions add <NOM> --data-file=-`.

---

## 6. Sauvegarde et stratégie de migration PostgreSQL (Cloud SQL)

**Règle absolue : ne lancez JAMAIS de migration destructive et ne remplacez JAMAIS une base existante sans sauvegarde préalable.**

### 6.1 Sauvegarde à la demande (avant toute migration)

```bash
gcloud sql backups create \
  --instance="ludo-consulting-technova" \
  --description="Sauvegarde pre-deploiement $(date +%Y-%m-%d_%H%M)" \
  --project="festive-ray-517009-r3"
```

### 6.2 Vérifier l’état de la base cible (via Cloud SQL Auth Proxy dans Cloud Shell)

```bash
# Télécharger ou lancer cloud-sql-proxy si nécessaire, puis :
cloud-sql-proxy "festive-ray-517009-r3:us-east1:ludo-consulting-technova" --port=5433 &
PROXY_PID=$!

# Compter les tables existantes (lecture seule)
psql "host=127.0.0.1 port=5433 dbname=<SQL_DB_NAME> user=<SQL_ADMIN_USER>" \
  -c "SELECT count(*) AS table_count FROM information_schema.tables WHERE table_schema='public';"
```

### 6.3 Synchroniser le schéma Drizzle (uniquement si la base cible est vide ou validée)

```bash
export SQL_HOST="127.0.0.1"
export SQL_PORT="5433"
export SQL_SSL="false"
export SQL_DB_NAME="<VOTRE_BASE>"
export SQL_ADMIN_USER="<VOTRE_ADMIN_SQL>"
read -rs -p "SQL_ADMIN_PASSWORD: " SQL_ADMIN_PASSWORD && echo && export SQL_ADMIN_PASSWORD

# Vérifier le plan Drizzle AVANT de confirmer (répondez Non si la moindre suppression apparaît)
npm run db:push

unset SQL_ADMIN_PASSWORD
kill "$PROXY_PID" || true
```

---

## 7. Build Docker & publication dans Artifact Registry

```bash
export PROJECT_ID="festive-ray-517009-r3"
export REGION="us-east1"
export AR_REPO="ludo-consulting"
export IMAGE_TAG="$(git rev-parse --short HEAD)-$(date +%Y%m%d%H%M)"
export IMAGE_URI="${REGION}-docker.pkg.dev/${PROJECT_ID}/${AR_REPO}/ludo-consulting-api:${IMAGE_TAG}"

# Créer le dépôt Artifact Registry (une seule fois)
gcloud artifacts repositories create "$AR_REPO" \
  --repository-format=docker \
  --location="$REGION" \
  --description="Images backend Ludo_Consulting-TechNova" \
  --project="$PROJECT_ID"

# Construire et publier l'image via Google Cloud Build (aucun Docker local requis)
gcloud builds submit \
  --tag "$IMAGE_URI" \
  --project="$PROJECT_ID" \
  .

echo "Image publiée : $IMAGE_URI"
```

---

## 8. Déploiement du backend sur Google Cloud Run (`us-east1`)

**Option 1 — Ligne de commande `gcloud run deploy` (recommandé au premier déploiement) :**

```bash
export SQL_DB_NAME="<VOTRE_BASE_EXACTE>"
export SQL_USER="<VOTRE_USER_EXACT>"

gcloud run deploy ludo-consulting-api \
  --image="$IMAGE_URI" \
  --region="us-east1" \
  --project="festive-ray-517009-r3" \
  --platform=managed \
  --execution-environment=gen2 \
  --service-account="ludo-cloudrun-sa@festive-ray-517009-r3.iam.gserviceaccount.com" \
  --allow-unauthenticated \
  --port=8080 \
  --cpu=1 \
  --memory=1Gi \
  --no-cpu-throttling \
  --cpu-boost \
  --min-instances=1 \
  --max-instances=1 \
  --concurrency=80 \
  --timeout=3600 \
  --session-affinity \
  --add-cloudsql-instances="festive-ray-517009-r3:us-east1:ludo-consulting-technova" \
  --set-env-vars="NODE_ENV=production,API_ONLY_MODE=true,APP_URL=https://ludoconsulting-technova.vercel.app,ALLOWED_ORIGINS=https://ludoconsulting-technova.vercel.app,FIREBASE_PROJECT_ID=ludo-consulting-technova,SQL_HOST=/cloudsql/festive-ray-517009-r3:us-east1:ludo-consulting-technova,SQL_DB_NAME=${SQL_DB_NAME},SQL_USER=${SQL_USER},SQL_POOL_MAX=10,SQL_SSL=false,PRIVATE_STORAGE_BACKEND=gcs,PRIVATE_STORAGE_BUCKET=ludo-consulting-private-festive-ray-517009-r3,GCS_SIGNER_SERVICE_ACCOUNT_EMAIL=ludo-cloudrun-sa@festive-ray-517009-r3.iam.gserviceaccount.com,AI_WORKER_MODE=cron_only,ADMIN_EMAILS=lichtensteinerleroitelet@gmail.com,SASPAY_ENV=sandbox" \
  --set-secrets="SQL_PASSWORD=ludo-sql-password:latest,DOWNLOAD_TOKEN_SECRET=ludo-download-token-secret:latest,LIVE_TOKEN_SECRET=ludo-live-token-secret:latest,CRON_SECRET=ludo-cron-secret:latest"
```

**Option 2 — Déploiement déclaratif via `cloudrun-service.yaml` :**

```bash
sed "s|IMAGE_TAG|${IMAGE_TAG}|g" cloudrun-service.yaml > /tmp/cloudrun-rendered.yaml
gcloud run services replace /tmp/cloudrun-rendered.yaml --region="us-east1" --project="festive-ray-517009-r3"
rm -f /tmp/cloudrun-rendered.yaml
```

Récupérer l’URL réelle du service déployé (SANS `/api` à la fin) :

```bash
export CLOUD_RUN_URL="$(gcloud run services describe ludo-consulting-api --region=us-east1 --project=festive-ray-517009-r3 --format='value(status.url)')"
echo "URL Cloud Run : $CLOUD_RUN_URL"
```

### 8.1 Configurer Cloud Scheduler pour le worker IA (`AI_WORKER_MODE=cron_only`)

```bash
CRON_VALUE="$(gcloud secrets versions access latest --secret=ludo-cron-secret --project=festive-ray-517009-r3)"

gcloud scheduler jobs create http ludo-ai-worker-tick \
  --location="us-east1" \
  --schedule="*/5 * * * *" \
  --uri="${CLOUD_RUN_URL}/api/cron/ai-tick" \
  --http-method=POST \
  --headers="X-Cron-Secret=${CRON_VALUE}" \
  --attempt-deadline=60s \
  --project="festive-ray-517009-r3"

unset CRON_VALUE
```

---

## 9. Configuration Vercel & Firebase Authentication

### 9.1 Variables d’environnement Vercel (Frontend public)

Dans **Vercel Dashboard** → projet `ludoconsulting-technova` → **Settings** → **Environment Variables** (cocher **Production** et **Preview**) :

| Variable | Valeur attendue |
|---|---|
| `VITE_API_BASE_URL` | `https://ludo-consulting-api-XXXXXXXXXX-ue.a.run.app` *(URL exacte Cloud Run, **SANS** `/api` final)* |
| `VITE_FIREBASE_PROJECT_ID` | `ludo-consulting-technova` |
| `VITE_FIREBASE_AUTH_DOMAIN` | `ludo-consulting-technova.firebaseapp.com` |
| `VITE_FIREBASE_API_KEY` | *(Clé Web publique depuis Firebase Console → Paramètres du projet → Vos applications)* |
| `VITE_FIREBASE_STORAGE_BUCKET` | `ludo-consulting-technova.firebasestorage.app` |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | `895756261550` |
| `VITE_FIREBASE_APP_ID` | `1:895756261550:web:7c5f93924131908fd4b53f` |

> **Ne mettez JAMAIS** de secrets serveur (`SQL_PASSWORD`, `GEMINI_API_KEY`, `SASPAY_SECRET_KEY`, `CRON_SECRET`, `DOWNLOAD_TOKEN_SECRET`, `LIVE_TOKEN_SECRET`) dans Vercel ni avec un préfixe `VITE_`.

Après ajout des 7 variables, lancez un **Redeploy sans cache** (*Deployments → ⋯ → Redeploy → décocher "Use existing Build Cache"*).

### 9.2 Domaines autorisés dans Firebase Console

Ouvrez **Firebase Console** (projet **`ludo-consulting-technova`**) → **Authentication** → **Settings** → **Authorized domains**, vérifiez que les domaines suivants sont présents :
- `ludoconsulting-technova.vercel.app`
- `ludo-consulting-technova.firebaseapp.com`
- `localhost`

Vérifiez aussi que le fournisseur **Google** est activé dans **Authentication → Sign-in method**.

---

## 10. Tableau récapitulatif des variables d’environnement

| Variable | Où | Obligatoire | Secret | Rôle |
|---|---|---|---|---|
| `API_ONLY_MODE` | Cloud Run | Oui (`true`) | Non | Désactive le service SPA côté backend |
| `ALLOWED_ORIGINS` | Cloud Run | Oui | Non | Origines CORS + WebSocket autorisées (`https://ludoconsulting-technova.vercel.app`) |
| `APP_URL` | Cloud Run | Oui | Non | URL publique pour `robots.txt` / `sitemap.xml` / liens |
| `FIREBASE_PROJECT_ID` | Cloud Run | Oui | Non | `ludo-consulting-technova` (strict en `API_ONLY_MODE=true`) |
| `SQL_HOST` | Cloud Run | Oui | Non | `/cloudsql/festive-ray-517009-r3:us-east1:ludo-consulting-technova` |
| `SQL_DB_NAME` | Cloud Run | Oui | Non | Nom exact de la base PostgreSQL |
| `SQL_USER` | Cloud Run | Oui | Non | Utilisateur PostgreSQL applicatif |
| `SQL_PASSWORD` | Secret Manager | Oui | **Oui** | Mot de passe PostgreSQL |
| `SQL_POOL_MAX` | Cloud Run | Rec. (`10`) | Non | Taille du pool PostgreSQL par instance (2–30) |
| `SQL_SSL` | Cloud Run | Non (`false`) | Non | `false` via socket Unix Cloud SQL |
| `PRIVATE_STORAGE_BACKEND` | Cloud Run | Oui (`gcs`) | Non | `gcs` (production) ou `postgres_blob` (repli persistant) |
| `PRIVATE_STORAGE_BUCKET` | Cloud Run | Oui si `gcs` | Non | Bucket privé GCS (`us-east1`) |
| `GCS_SIGNER_SERVICE_ACCOUNT_EMAIL` | Cloud Run | Oui (vidéos > 22 Mo) | Non | Email du SA signant les URLs V4 GCS |
| `AI_WORKER_MODE` | Cloud Run | Oui (`cron_only`) | Non | `cron_only` (avec Cloud Scheduler) |
| `ADMIN_EMAILS` | Cloud Run | Oui | Non | Emails admin bootstrap |
| `DOWNLOAD_TOKEN_SECRET` | Secret Manager | Oui | **Oui** | Signature HMAC des liens de téléchargement privés |
| `LIVE_TOKEN_SECRET` | Secret Manager | Oui | **Oui** | Signature HMAC des jetons LUDO LIVE CLASS |
| `CRON_SECRET` | Secret Manager | Oui | **Oui** | Authentification de `POST /api/cron/ai-tick` |
| `SASPAY_ENV` | Cloud Run | Rec. (`sandbox`) | Non | Maintenu en `sandbox` jusqu’à validation finale |
| `SASPAY_SECRET_KEY` / `SASPAY_WEBHOOK_SECRET` | Secret Manager | Optionnel | **Oui** | Clés serveur SasPay (uniquement lors de l’activation) |
| `GEMINI_API_KEY` | Secret Manager | Optionnel | **Oui** | Clé serveur pour LUDO AI MANAGER |
| `LIVEKIT_URL` / `API_KEY` / `API_SECRET` | Cloud Run / SM | Optionnel | **Oui** | SFU LiveKit pour grandes classes (> 10 participants) |

---

## 11. Tests de validation après déploiement

```bash
# 1. Script automatisé complet (santé, DB, catalogue, 401 auth, webhooks, CORS, sécurité)
node scripts/verify-api.mjs "$CLOUD_RUN_URL" "https://ludoconsulting-technova.vercel.app"

# 2. Vérifications manuelles rapides
curl -fsS "${CLOUD_RUN_URL}/health" && echo
curl -fsS "${CLOUD_RUN_URL}/api/health/ready" && echo
curl -i "https://ludoconsulting-technova.vercel.app/api/public/home" # doit renvoyer 404 application/json
```

Contrôles navigateur sur `https://ludoconsulting-technova.vercel.app` :
1. Accueil, Academy, Market, Solutions chargent les vraies données PostgreSQL et les 29 images statiques sans erreur CORS dans la console.
2. Connexion Google Sign-In fonctionne (projet `ludo-consulting-technova`, zéro `auth/unauthorized-domain`).
3. `GET /api/me` renvoie `200` avec le profil authentifié ; un compte suspendu reçoit `403`.
4. Dépôt d’un justificatif de paiement enregistre le fichier dans GCS (`stored_files.storage_backend = 'gcs'`) et s’affiche correctement via `GET /api/payments/:id/proof-file`.
5. LUDO LIVE CLASS : WebSocket `wss://...` connecté, upload d’un document PDF persistant, arrêt d’un enregistrement vidéo via URL signée GCS.

---

## 12. Procédure de Rollback (retour arrière rapide)

### A. Rollback Backend Cloud Run (< 30 secondes)

```bash
# 1. Lister les dernières révisions stables
gcloud run revisions list \
  --service=ludo-consulting-api \
  --region=us-east1 \
  --project=festive-ray-517009-r3

# 2. Basculer 100 % du trafic vers la révision précédente saine
gcloud run services update-traffic ludo-consulting-api \
  --to-revisions="ludo-consulting-api-00001-xxx=100" \
  --region=us-east1 \
  --project=festive-ray-517009-r3
```

### B. Rollback Frontend Vercel (< 30 secondes)

**Vercel Dashboard** → projet `ludoconsulting-technova` → **Deployments** → cliquer sur le déploiement sain précédent → **⋯** → **Promote to Production**.

### C. Rollback Base de données Cloud SQL (en cas d’anomalie de migration)

```bash
# 1. Lister les sauvegardes disponibles
gcloud sql backups list \
  --instance="ludo-consulting-technova" \
  --project="festive-ray-517009-r3"

# 2. Restaurer la sauvegarde prise avant la migration (UNIQUEMENT après validation explicite)
gcloud sql backups restore <BACKUP_ID> \
  --restore-instance="ludo-consulting-technova" \
  --project="festive-ray-517009-r3"
```

---

## 13. Notes d’évolution (haute disponibilité multi-instances)

Actuellement, `cloudrun-service.yaml` fixe `minScale: 1` et `maxScale: 1` avec `sessionAffinity: true` parce que :
- les salles WebSocket / tableaux blancs / flux SSE (`src/lib/liveClass/hub.ts`) sont stockés en mémoire RAM,
- les compteurs de limitation de débit (`src/middleware/rateLimit.ts`) sont stockés en mémoire RAM.

Avant d’augmenter `maxScale > 1`, ajoutez **Memorystore Redis** (pub/sub WS/SSE + rate limiting partagé) et/ou activez **LiveKit Cloud SFU** (`LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`).
