# Mise en service hors démo locale

État vérifié le 22 décembre : Neon Auth n'est pas activé sur les branches test-catalog ou dev-catalog. Le service Render existant utilise un rôle de lecture du catalogue. Ne pas utiliser le session temporaire de la démo comme mécanisme de production ni élargir le rôle public.

## Lot de préproduction à valider
1. Activer une identité gérée (Neon Auth / Managed Better Auth si compatible avec le projet) sur la seule branche test-catalog. Vérifier la région et les restrictions réseau avant l'activation. N'inviter aucun vrai tiers pendant la validation.
2. Tester une session nominative privée : connexion, déconnexion, expiration, récupération et changement du mot de passe. Le serveur doit vérifier l'identité et l'autorisation admin sur chaque route, pas seulement masquer les écrans. Autoriser seulement les administrateurs désignés ; ne pas attribuer de privilèges via une inscription publique.
3. Créer des rôles d'application séparés par fonction : lecteur du catalogue public, création de commande avec accès minimal, administration du catalogue et des réglages, consultation des commandes. Ne jamais transmettre un identifiant PostgreSQL au client et ne pas réutiliser le migrateur pour les requêtes courantes.
4. Appliquer 003_orders.sql et 004_shop_settings.sql d'abord sur test-catalog, puis vérifier le périmètre des droits. Ne pas lancer de seeder de prix réel sans validation.
5. Déployer un aperçu séparé testable. Mettre en place le téléversement Cloudinary signé côté serveur (dossier Noura, vérification du type/poids), conserver seulement les références dans PostgreSQL. Ne pas dévoiler la clé de signature ni supprimer à distance des photos existantes.
6. Vérifier les valeurs réelles auprès de la propriétaire : catalogue et prix FCFA, téléphone/adresse/horaires, réseaux, retrait, zones et frais, opérateurs et mode de confirmation Mobile Money. Réaliser les tests bout en bout sans paiements et sans données réelles de clients.
7. Ne promouvoir que si tous les critères sont vérifiés, avec plan de retour arrière et confirmation que les bonnes cibles Render, Neon et Vercel sont utilisées.

## Ce que la démo n'est pas
Le script local-browser-check.mjs --demo n'est ni un hébergement public, ni un véritable compte administrateur. Les entrées et commandes sont fictives et disparaissent à sa fermeture. Les ports et le mot de passe sont renouvelés à chaque lancement.
