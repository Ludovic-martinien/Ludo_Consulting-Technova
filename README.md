# Ludo_Consulting_Technolova — Plateforme Numérique MVP 1.0

**Slogan :** « Innover - Développer - Réussir »  
**Marchés :** Gabon · Afrique francophone · Diaspora africaine francophone  
**Langues :** Français (principal) & Anglais (sélecteur instantané)  
**Devise :** FCFA (XAF)

---

## 1. Présentation des trois pôles

1. **Ludo Academy (`/academy`)** — Formation professionnelle en ligne  
   - Formation phare mise en avant : *« Vibe Coding et création d’applications avec l’intelligence artificielle »* (tarif et dates configurables par l’administrateur).
   - Parcours évolutifs pré-créés : IA & ChatGPT, Canva & infographie, Python, Bureautique professionnelle, Développement web & mobile, Automatisation & agents IA.
   - Catalogue, fiche détaillée, objectifs pédagogiques, modules, aperçus de leçons, calendrier des sessions avec calcul des places restantes, inscription en ligne et suivi de progression.

2. **Ludo Digital Solutions (`/solutions`)** — Services numériques  
   - 8 catégories complètes : développement web/mobile, applications IA, automatisation, sites vitrines professionnels, maintenance informatique à distance, cybersécurité & réseaux, infographie/identité visuelle, supports professionnels.
   - Galerie d’exemples de réalisations (modifiables) et formulaire de **demande de devis** connecté à PostgreSQL avec référence unique (`LUDO-DEV-...`).

3. **Ludo Digital Market (`/market`)** — Boutique numérique  
   - Recherche, filtres par catégorie, fiches produits avec aperçu, panier d’achat, commande en FCFA (XAF).
   - **Stockage privé sécurisé (`private_storage/`)** : aucun fichier payant n’est exposé publiquement. Les téléchargements sont délivrés via des liens temporaires signés (HMAC-SHA256, valables 120 s) uniquement après validation effective du paiement (`paid`).

---

## 2. Choix techniques & architecture

Dans l’environnement d’exécution AI Studio, la plateforme tourne sur une architecture Full-Stack opérationnelle et prête à l’emploi :
- **Frontend :** React 19, TypeScript, Tailwind CSS v4, Vite, Lucide Icons, Recharts.
- **Backend :** Express (`server.ts`), validation Zod côté client et serveur, contrôle d’accès par rôles (RBAC), limitation de requêtes (rate limiting), gestion centralisée des erreurs.
- **Base de données :** PostgreSQL (Cloud SQL) via **Drizzle ORM** (`src/db/schema.ts`, 16 tables relationnelles avec clés étrangères et index).
- **Authentification :** **Firebase Authentication** (Google Sign-In via `signInWithPopup` et vérification des jetons JWT côté serveur via `firebase-admin`).
- **Portabilité Supabase :** les scripts SQL complets et règles **Row Level Security (RLS)** sont fournis dans `supabase/migrations/001_initial_schema.sql` et `supabase/migrations/002_rls_policies.sql`.

### Arborescence principale

```text
├── server.ts                          # Serveur Express + API REST + SEO (/sitemap.xml, /robots.txt)
├── index.html                         # Méta SEO, Open Graph, Twitter Cards, JSON-LD, Google Fonts
├── private_storage/                   # Fichiers privés téléchargeables (jamais servis en statique)
├── supabase/migrations/
│   ├── 001_initial_schema.sql         # Schéma PostgreSQL complet avec contraintes et index
│   └── 002_rls_policies.sql           # Politiques RLS strictes par utilisateur et rôle
├── src/
│   ├── db/                            # schema.ts, index.ts (pg Pool objet), drizzle.config.ts, repository.ts
│   ├── lib/                           # firebase.ts, firebase-admin.ts, security.ts, validators.ts, i18n.ts, format.ts
│   ├── middleware/                    # auth.ts (Firebase + RBAC), rateLimit.ts
│   ├── context/AppContext.tsx         # Routeur SPA, auth en mémoire, langue FR/EN, panier, paramètres
│   ├── components/                    # Header, Footer, BrandMark (logo personnalisable), CartDrawer, MediaFrame, admin/
│   └── pages/                         # HomePage, AcademyPage, CourseDetailPage, SolutionsPage, MarketPage,
│                                      # ProductDetailPage, ContactPage, AuthPage, ClientSpacePage, AdminDashboardPage, NotFoundPage
└── .env.example                       # Variables d'environnement sans valeurs secrètes
```

---

## 3. Système de paiement (Mode manuel + Webhook agrégateur prêt)

Conformément au cahier des charges, **aucune fausse clé API ni simulation de paiement confirmé** n’est présente :

1. Le client passe commande ou s’inscrit à une formation (choix indicatif : **Airtel Money**, **Moov Money**, **virement bancaire**, **carte via agrégateur à venir**).
2. Le serveur calcule le montant exact depuis PostgreSQL et génère une référence unique (`LUDO-ORD-...` / `LUDO-ENR-...` et `LUDO-PAY-...`).
3. Le statut initial est **toujours** `pending` (*En attente de paiement*).
4. Le client effectue son règlement selon les instructions configurées par l’administrateur, puis transmet sa référence de transaction depuis **`/espace`**. Le statut passe à `processing` (*En cours de vérification*).
5. L’administrateur vérifie la réception réelle dans **`/admin` → Paiements manuels** et confirme (`paid`) ou refuse (`failed`, `cancelled`, `refunded`).
6. **Seulement après confirmation (`paid`)**, les produits numériques deviennent téléchargeables ou l’inscription à la formation est activée (`active`), avec notification envoyée au client.

### Activation future d’un agrégateur (Gabon / Afrique centrale)
L’endpoint `POST /api/webhooks/payment` est pré-construit avec vérification cryptographique **HMAC-SHA256** (`crypto.timingSafeEqual`) et contrôle de cohérence du montant. Il reste inactif (HTTP `503`) tant que `PAYMENT_WEBHOOK_SECRET` n’est pas configuré.

---

## 4. Accès administrateur & sécurité

- **Aucun mot de passe administrateur public ou codé en dur.**
- L’accès à `/admin` est protégé côté interface **et** sur chaque route `/api/admin/*` par vérification du jeton Firebase + contrôle du rôle `admin` dans PostgreSQL.
- Déclarez les adresses e-mail administratrices dans la variable d’environnement `ADMIN_EMAILS` (séparées par des virgules), ou attribuez le rôle depuis **`/admin` → Utilisateurs & rôles**.
- Les jetons d’authentification restent exclusivement en mémoire (jamais dans `localStorage`).
- L’emplacement du logo dans l’en-tête et le pied de page est **personnalisable** depuis **`/admin` → Paramètres du site** (champ `URL du logo officiel`).

---

## 5. Variables d’environnement

Copiez `.env.example` en `.env` (ne jamais commiter `.env`) :
- `APP_URL` — URL publique de la plateforme
- `SQL_HOST`, `SQL_DB_NAME`, `SQL_USER`, `SQL_PASSWORD` — connexion PostgreSQL applicative (méthode objet)
- `SQL_ADMIN_USER`, `SQL_ADMIN_PASSWORD` — migrations Drizzle uniquement
- `ADMIN_EMAILS` — e-mails autorisés comme administrateurs
- `DOWNLOAD_TOKEN_SECRET` — secret de signature des liens temporaires de téléchargement (min. 32 caractères en production)
- `PAYMENT_AGGREGATOR_API_URL`, `PAYMENT_AGGREGATOR_API_KEY`, `PAYMENT_WEBHOOK_SECRET` — à renseigner après contractualisation avec un agrégateur compatible Gabon

---

## 6. Connexion GitHub & Déploiement sur Vercel / Cloud Run

### Connexion à GitHub
```bash
git init
git add .
git commit -m "feat: Ludo_Consulting_Technolova MVP 1.0"
git branch -M main
git remote add origin https://github.com/<votre-compte>/ludo-consulting-technolova.git
git push -u origin main
```

### Déploiement
1. **Depuis AI Studio (recommandé pour ce runtime Cloud SQL + Express) :** publiez directement vers Cloud Run ; toutes les variables `SQL_*` et l’authentification Firebase sont gérées automatiquement.
2. **Déploiement sur Vercel avec Supabase externe :**
   - Créez un projet Supabase et exécutez `supabase/migrations/001_initial_schema.sql` puis `supabase/migrations/002_rls_policies.sql` dans le SQL Editor.
   - Créez un bucket Storage **privé** nommé `private-products` et déposez-y vos fichiers payants.
   - Connectez votre dépôt GitHub dans **Vercel → Add New Project**.
   - Ajoutez toutes les variables d’environnement requises dans **Vercel → Settings → Environment Variables** (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `DOWNLOAD_TOKEN_SECRET`, `ADMIN_EMAILS`).
   - Lancez le build (`npm run build`) et testez sur votre sous-domaine `*.vercel.app` avant de rattacher votre nom de domaine officiel.

---

## 7. Checklist de mise en production avant ouverture clients

- [ ] Remplacer le logo réservé par votre logo officiel (`Administration → Paramètres du site`)
- [ ] Renseigner l’adresse e-mail, le téléphone, le numéro WhatsApp international et les réseaux sociaux
- [ ] Saisir vos coordonnées marchandes réelles Airtel Money / Moov Money / RIB dans les instructions de paiement manuel
- [ ] Définir les dates de session et le tarif officiel de *« Vibe Coding et création d’applications avec l’IA »*
- [ ] Remplacer les produits, exemples portfolio et témoignages de démonstration par vos offres définitives
- [ ] Configurer `DOWNLOAD_TOKEN_SECRET` (chaîne aléatoire ≥ 32 caractères) dans les secrets de production
