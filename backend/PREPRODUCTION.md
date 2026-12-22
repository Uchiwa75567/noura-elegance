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

## Configuration candidate de préproduction
Les migrations 003, 004 et 005 sont requises. Exécuter PREPRODUCTION-ROLES.sql exclusivement sur test-catalog, après création de trois rôles distincts. Le migrateur seul gère administration.admins; inscrire l'identifiant Auth nominatif vérifié, jamais une simple adresse ou un rôle issu du navigateur. Ne fournir les connexions ni dans Git ni au navigateur.
Serveur: NODE_ENV=production, NOURA_PREPRODUCTION_ENABLED=1, DATABASE_URL (lecteur), ORDER_DATABASE_URL, ADMIN_DATABASE_URL, NEON_AUTH_BASE_URL (branche test), CORS_ORIGINS (exact preview), NOURA_CLOUDINARY_API_KEY/SECRET (facultatifs jusqu'au test autorisé). Aucun LOCAL_*.
Vercel preview seulement: VITE_PREPRODUCTION_ENABLED=1, VITE_PREPRODUCTION_API_URL=https://<service-test>, VITE_NEON_AUTH_URL=https://<auth-test>/noura_catalog/auth. N'activez pas sur main. Autoriser l'origine preview exacte dans Neon Auth. Les cookies et JWT sont gérés par le SDK Neon; le serveur contrôle signature EdDSA, issuer, audience, expiration, email vérifié, compte non banni et autorisation nominative. Aucun JWT n'est stocké manuellement dans le navigateur. Les JWT existants expirent en 15 minutes; désactiver le droit applicatif révoque immédiatement toutes les requêtes protégées.
Vérifier inscription privée, vérification OTP, récupération et réinitialisation, expiration, logout, mobile/Safari (cookies tiers), accès sans jeton/refus utilisateur non autorisé, édition catalogue et commandes fictives. Ne promouvoir ni configurer SMTP prod avant approbation de la propriétaire et vérification réelle. L'upload simulé ne fonctionne qu'en mode local de démo.

## Ce que la démo n'est pas
Le script local-browser-check.mjs --demo n'est ni un hébergement public, ni un véritable compte administrateur. Les entrées et commandes sont fictives et disparaissent à sa fermeture. Les ports et le mot de passe sont renouvelés à chaque lancement.
