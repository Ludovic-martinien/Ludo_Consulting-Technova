# Checklist Sécurité & Déploiement MVP — Ludo_Consulting_Technolova
*(Ressource pédagogique protégée — Ludo Academy)*

- [ ] Variables d'environnement sensibles stockées hors du code source (`.env` ignoré par Git)
- [ ] Fichier `.env.example` documenté sans aucune valeur secrète
- [ ] Authentification active et vérifiée côté serveur sur chaque route privée
- [ ] Contrôle des rôles (RBAC) appliqué sur toutes les actions administrateur
- [ ] Règles RLS (Row Level Security) activées sur Supabase/PostgreSQL
- [ ] Fichiers payants placés dans un stockage privé avec liens signés temporaires
- [ ] Test responsive complet : smartphone Android/iOS, tablette, ordinateur 1440px
- [ ] Titres SEO, méta-descriptions, `robots.txt` et `sitemap.xml` vérifiés
- [ ] Sauvegarde base de données planifiée avant l'ouverture au public
