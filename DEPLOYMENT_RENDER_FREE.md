# Guide de déploiement 100 % gratuit — Ludo_Consulting-TechNova

Architecture cible conservée sans refonte :
- **Frontend** : React 19 + Vite 8 + Tailwind CSS v4 → **Vercel** (`https://ludoconsulting-technova.vercel.app`)
- **Backend** : Node.js 22 + Express 4 + WebSocket + SSE → **Render (Free Tier)**
- **Base de données** : PostgreSQL + Drizzle ORM (**69 tables**, **68 séquences**) → **Neon PostgreSQL (Free Tier)**
- **Authentification** : **Firebase Authentication** (projet `ludo-consulting-technova`, vérification RS256 par clés publiques Google — aucune clé privée JSON requise)
- **Stockage fichiers privés** : `PRIVATE_STORAGE_BACKEND=postgres_blob` (table PostgreSQL `stored_file_blobs`, zéro dépendance au disque éphémère de Render et zéro dépendance Google Cloud Storage)
- **Paiements** : architecture SasPay existante (`SASPAY_ENV=sandbox` par défaut)

> **Sécurité** : ne commitez **jamais** de fichier `.env`, de mot de passe, de `DATABASE_URL` ni de sauvegarde `private_storage/backups/*.json` sur GitHub. Le dossier `private_storage/backups/` est déjà exclu par `.gitignore` et `.dockerignore`, et bloqué (`HTTP 403`) par Express.

---

## Limites connues des offres gratuites (à garder en tête)

| Service | Limites gratuites actuelles | Impact et bonne pratique |
| --- | --- | --- |
| **Render Web Service (Free)** | 512 Mo RAM, ~0,1 vCPU, 750 h/mois, **mise en veille après 15 min d’inactivité** | Le premier appel après veille prend **~50–60 s** (cold start). Le backend est précompilé avec `esbuild` (`server.js`) pour minimiser la RAM et accélérer le réveil. |
| **WebSocket & SSE (LUDO LIVE CLASS)** | Actifs pendant les échanges, coupés lors de la mise en veille ou d’un redéploiement | Le serveur envoie déjà un ping WebSocket et un keepalive SSE (`: keepalive`) toutes les **25 s** (`X-Accel-Buffering: no`). Les cours actifs maintiennent Render éveillé. |
| **Uploads sur 512 Mo RAM** | Disque local éphémère ; blobs stockés dans Neon (`1 Go`) | Les **preuves de paiement** et **documents PDF/images** fonctionnent normalement. Évitez les **enregistrements vidéo volumineux** tant qu’un stockage objet externe n’est pas ajouté. |
| **Neon PostgreSQL (Free)** | **1 Go** de stockage (votre base actuelle pèse ~15 Mo), **100 h-CU/mois**, veille auto après 5 min, **aucune expiration** | Conservez `AI_WORKER_MODE=cron_only` (ou `disabled`) pour laisser la base se mettre en veille et rester largement sous les 100 h-CU/mois. |

---

## Étape 1 — Créer la base Neon PostgreSQL (gratuit)

1. Créez un compte gratuit sur [neon.tech](https://neon.tech) puis un nouveau projet :
   - **Nom** : `ludo-consulting-technova`
   - **Version PostgreSQL** : `17` ou `18` (100 % compatible avec le schéma et `plpgsql`)
   - **Région recommandée** : **AWS Europe (Frankfurt) — `eu-central-1`** *(même région que `render.yaml` pour minimiser la latence entre Render, Neon et Libreville)*.
2. Dans **Connection Details**, copiez **la chaîne de connexion DIRECTE** *(décochez « Connection pooling » — l’hôte **ne doit PAS** contenir `-pooler`)* afin que les verrous de session PostgreSQL (`pg_try_advisory_lock`) utilisés par le worker IA fonctionnent de façon fiable.
   - Format attendu : `postgresql://USER:PASSWORD@ep-xxxx.eu-central-1.aws.neon.tech/neondb?sslmode=require`

---

## Étape 2 — Sauvegarder la base actuelle, créer les 69 tables et restaurer (sans perte)

*(À exécuter uniquement lorsque vous êtes prêt à transférer vos données.)*

### 2.1 Exporter la base source (100 % lecture seule)
```bash
npm run db:snapshot:export
```
Le fichier est créé localement dans `private_storage/backups/ludo_snapshot_<date>.json` (permissions `0600`, empreinte **SHA-256** intégrée).

Vérifiez son intégrité hors-ligne :
```bash
node scripts/db-snapshot.mjs inspect --file private_storage/backups/<FICHIER>.json
```

### 2.2 Pousser le schéma Drizzle (69 tables) sur Neon
```bash
export TARGET_DATABASE_URL="postgresql://<VOTRE_URL_DIRECTE_NEON>?sslmode=require"
DATABASE_URL="$TARGET_DATABASE_URL" npm run db:push
```

### 2.3 Simuler la restauration (`--dry-run`, aucune écriture)
```bash
node scripts/db-snapshot.mjs restore \
  --file private_storage/backups/<FICHIER>.json \
  --url-env TARGET_DATABASE_URL \
  --dry-run
```

### 2.4 Exécuter la restauration atomique (transaction unique avec ROLLBACK automatique en cas d’erreur)
```bash
node scripts/db-snapshot.mjs restore \
  --file private_storage/backups/<FICHIER>.json \
  --url-env TARGET_DATABASE_URL \
  --confirm
```
*Le script insère les tables dans l’ordre topologique des clés étrangères, préserve les identifiants exacts, synchronise les **68 séquences PostgreSQL**, puis vérifie automatiquement `COUNT(*)` sur les **69 tables**.*

### 2.5 Contrôle indépendant avant/après
```bash
node scripts/db-snapshot.mjs verify \
  --file private_storage/backups/<FICHIER>.json \
  --url-env TARGET_DATABASE_URL
```
Attendez : `Tables conformes : 69/69`.

---

## Étape 3 — Configurer Firebase Authentication (`ludo-consulting-technova`)

1. Ouvrez la **console Firebase** → projet **`ludo-consulting-technova`**.
2. **Authentication → Settings → Authorized domains** → ajoutez :
   - `ludoconsulting-technova.vercel.app`
3. Vérifiez dans **Authentication → Sign-in method** que **Google** et **E-mail/Mot de passe** sont activés.
4. Dans **Project settings → General → Vos applications (Web)**, récupérez la clé Web (`apiKey`) pour Vercel.

---

## Étape 4 — Déployer le backend Express sur Render (gratuit)

1. Poussez votre dépôt à jour sur **GitHub** *(vérifiez qu’aucun `.env` ni `private_storage/backups/*.json` n’est suivi par Git)*.
2. Ouvrez [dashboard.render.com](https://dashboard.render.com) → **New + → Blueprint** → sélectionnez votre dépôt GitHub (Render détecte automatiquement **`render.yaml`**).
   - *Option manuelle si vous n’utilisez pas Blueprint* : **New + → Web Service**, Runtime **Node**, Plan **Free**, Région **Frankfurt**, Health Check Path **`/api/health`** :
     - **Build Command** : `npm install --include=dev --no-audit --no-fund && npm run build:backend`
     - **Start Command** : `npm run start:render`
3. Renseignez les variables d’environnement **secrètes** dans Render :

| Variable Render | Obligatoire | Valeur / origine |
| --- | --- | --- |
| `NODE_VERSION` | Oui | `22` |
| `NODE_ENV` | Oui | `production` |
| `API_ONLY_MODE` | Oui | `true` |
| `APP_URL` | Oui | `https://ludoconsulting-technova.vercel.app` |
| `ALLOWED_ORIGINS` | Oui | `https://ludoconsulting-technova.vercel.app` |
| `FIREBASE_PROJECT_ID` | Oui | `ludo-consulting-technova` |
| `ADMIN_EMAILS` | Oui | `lichtensteinerleroitelet@gmail.com` |
| `DATABASE_URL` | **Oui (secret)** | URL **directe** Neon (`?sslmode=require`, sans `-pooler`) |
| `SQL_POOL_MAX` | Oui | `5` |
| `PRIVATE_STORAGE_BACKEND` | Oui | `postgres_blob` |
| `AI_WORKER_MODE` | Oui | `cron_only` |
| `SASPAY_ENV` | Oui | `sandbox` (`sandbox` ou `live`) |
| `DOWNLOAD_TOKEN_SECRET` | **Oui (secret)** | Généré par Render (`generateValue: true`) ou 64 hex aléatoires |
| `LIVE_TOKEN_SECRET` | **Oui (secret)** | Généré par Render (`generateValue: true`) ou 64 hex aléatoires |
| `CRON_SECRET` | **Oui (secret)** | Généré par Render (`generateValue: true`) ou 64 hex aléatoires |
| `GEMINI_API_KEY` | Optionnel (secret) | Clé serveur pour LUDO AI MANAGER / CLIENT |
| `SASPAY_SECRET_KEY` | Requis pour SasPay (secret) | Clé secrète API SasPay (`sk_test_...` ou `sk_live_...`) |
| `SASPAY_WEBHOOK_SECRET` | Requis pour SasPay (secret) | Secret HMAC webhook SasPay (`whsec_...`) |
| `SASPAY_API_BASE_URL` | Optionnel | Surcharge URL API SasPay (laisser vide pour le défaut selon `SASPAY_ENV`) |
| `PAYMENT_WEBHOOK_SECRET` | Optionnel (secret) | Secret webhook générique de secours |

*(Remarque : `PORT` est injecté automatiquement par Render.)*

4. Une fois le déploiement **Live**, copiez l’URL publique Render (ex. `https://ludo-consulting-api.onrender.com`, **sans `/` ni `/api` final**), configurez l’URL webhook dans le tableau de bord SasPay sur **`https://VOTRE-SERVICE.onrender.com/api/webhooks/payment`**, et testez l’API :
```bash
node scripts/verify-api.mjs https://VOTRE-SERVICE.onrender.com
```
Objectif : **`26 réussis, 0 échec`**, avec `db=true` sur `GET /api/health/ready`.

---

## Étape 5 — Connecter Vercel au backend Render et à Firebase

1. Ouvrez **Vercel** → votre projet → **Settings → Environment Variables** (**Production**).
2. Ajoutez exactement ces **7 variables** :

| Variable Vercel | Valeur |
| --- | --- |
| `VITE_API_BASE_URL` | `https://VOTRE-SERVICE.onrender.com` *(sans `/` ni `/api` final)* |
| `VITE_FIREBASE_API_KEY` | *(clé Web du projet `ludo-consulting-technova`)* |
| `VITE_FIREBASE_AUTH_DOMAIN` | `ludo-consulting-technova.firebaseapp.com` |
| `VITE_FIREBASE_PROJECT_ID` | `ludo-consulting-technova` |
| `VITE_FIREBASE_STORAGE_BUCKET` | `ludo-consulting-technova.firebasestorage.app` |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | `895756261550` |
| `VITE_FIREBASE_APP_ID` | `1:895756261550:web:7c5f93924131908fd4b53f` |

3. Allez dans **Deployments** → cliquez sur **Redeploy** *(décochez l’utilisation du cache de build pour injecter les variables `VITE_*`)*.

---

## Étape 6 — Optionnel : déclenchement gratuit du worker IA

Avec `AI_WORKER_MODE=cron_only`, le worker IA ne tourne pas en boucle en arrière-plan (pour économiser les 100 h-CU Neon). Si vous souhaitez automatiser ses tâches planifiées gratuitement :
- Configurez un cron gratuit (ex. `cron-job.org`, toutes les 1 à 6 heures selon vos besoins) vers :
  - **Méthode** : `POST`
  - **URL** : `https://VOTRE-SERVICE.onrender.com/api/cron/ai-tick`
  - **En-tête** : `X-Cron-Secret: <valeur CRON_SECRET de Render>`

---

## Checklist de tests après déploiement

- [ ] `GET https://VOTRE-SERVICE.onrender.com/api/health` → `HTTP 200`
- [ ] `GET https://VOTRE-SERVICE.onrender.com/api/health/ready` → `HTTP 200`, `db: true`, `storage: "postgres_blob"`
- [ ] `node scripts/verify-api.mjs https://VOTRE-SERVICE.onrender.com` → `26/26` réussis
- [ ] Accueil (`/`), `/academy` (`7` formations), `/solutions` (`8` services), `/market` (`6` produits) : contenus réels chargés sans bannière d’erreur
- [ ] Formulaires publics (`/contact`, devis sur `/solutions`) : enregistrement effectif dans Neon
- [ ] Connexion Google (`/auth`) : projet `ludo-consulting-technova`, aucune erreur `auth/unauthorized-domain`
- [ ] Espace client (`/espace`) : profil, inscriptions, commandes, notifications, téléchargements signés
- [ ] Espace admin (`/admin`) : bouton **Admin** visible avec `lichtensteinerleroitelet@gmail.com`, 21 onglets alimentés
- [ ] Panier, création de commande, envoi de preuve de paiement (image/PDF), reçu téléchargeable
- [ ] Notifications temps réel (SSE sur `/live`) et salle **LUDO LIVE CLASS** (WebSocket `wss://` + reconnexion)
- [ ] Réveil après veille Render (> 15 min d’inactivité) : bouton **Réessayer** opérationnel en cas de timeout initial
- [ ] Vérification GitHub : aucun fichier `.env` ni `private_storage/backups/*.json` présent dans le dépôt

---

## Sauvegarde régulière recommandée

Pensez à réaliser périodiquement une sauvegarde locale hors Git :
```bash
TARGET_DATABASE_URL="postgresql://<URL_DIRECTE_NEON>?sslmode=require" \
  node scripts/db-snapshot.mjs export --url-env TARGET_DATABASE_URL
```
Conservez l’export dans un emplacement privé chiffré (disque externe / coffre cloud privé), jamais dans un dépôt Git.
