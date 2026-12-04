# Guide de cadrage projet Vibe Coding — Ludo_Consulting_Technolova
*(Ressource pédagogique protégée — contenu modifiable par l'administration)*

## 1. Définition du problème métier
- Quel problème concret l'application résout-elle ?
- Qui sont les utilisateurs cibles (clients, apprenants, équipe interne, administrateur) ?
- Quel résultat mesurable attendez-vous dès la version 1.0 (MVP) ?

## 2. Inventaire des écrans essentiels
1. Page d'accueil et proposition de valeur
2. Pages métiers principales (3 maximum pour un MVP)
3. Formulaire d'action (inscription, devis, commande)
4. Espace personnel authentifié
5. Espace d'administration sécurisé

## 3. Modèle de données minimal
- Lister les entités (ex. `profiles`, `items`, `orders`, `payments`)
- Identifier quelles données sont publiques et lesquelles doivent être strictement privées (isolation par `user_id`)

## 4. Règles de sécurité avant génération
- Aucune clé secrète ou mot de passe codé en dur dans le frontend
- Validation des entrées côté client ET côté serveur
- Vérification des rôles côté serveur avant toute action d'administration
- Aucun paiement confirmé uniquement par redirection navigateur
