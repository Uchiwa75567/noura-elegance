# API catalogue Noura Aïcha

Le frontend React sur Vercel appelle une API HTTP Express sur Render. Seule l’API se connecte à PostgreSQL sur Neon. Node.js 24 est utilisé pour le backend.

## Démarrer et migrer

Dans `backend/`, copier `.env.example` vers `.env` puis renseigner les variables dans ce fichier ignoré par Git ou dans l’environnement du processus.

```sh
npm ci
npm run build
npm run migrate
npm start
```

| Variable | Utilisation |
| --- | --- |
| `MIGRATION_DATABASE_URL` | Connexion PostgreSQL directe avec les droits de migration, à fournir au processus de migration. |
| `DATABASE_URL` | Connexion PostgreSQL du rôle de lecture, à fournir au processus HTTP. |
| `CORS_ORIGINS` | Origines HTTP(S) exactes, séparées par des virgules, sans barre oblique finale. Une valeur vide bloque les requêtes des navigateurs qui envoient un en-tête `Origin`. |
| `PORT` | Port injecté par Render. En local, la valeur par défaut est `3001`. |

Pour Neon, choisir une connexion PostgreSQL directe pour les migrations et utiliser `sslmode=verify-full` pour les connexions distantes. Le service HTTP utilise un pool de cinq connexions au maximum. Conserver les deux URL côté serveur.

Les scripts SQL sont appliqués par ordre numérique dans une transaction, avec un verrou PostgreSQL pour sérialiser les exécutions concurrentes. La table `public.noura_schema_migrations` conserve les noms et sommes de contrôle. Ajouter un fichier numéroté pour chaque évolution.

Après la migration, exécuter ces droits avec le propriétaire des objets. Créer le rôle de connexion par SQL avec un secret généré et géré hors de Git, puis utiliser ses identifiants pour `DATABASE_URL`.

```sql
CREATE ROLE noura_catalog_reader LOGIN;
GRANT CONNECT ON DATABASE noura_catalog TO noura_catalog_reader;
GRANT USAGE ON SCHEMA catalog TO noura_catalog_reader;
GRANT SELECT ON catalog.public_products, catalog.public_categories, catalog.public_collections
TO noura_catalog_reader;
```

Avec `psql`, la commande interactive `\password noura_catalog_reader` permet de renseigner le mot de passe sans l’inscrire dans le script. Appliquer la création du rôle une seule fois sur la branche Neon visée, et accorder les droits après l’application du schéma.

## Modèle et publication

- `categories` et `collections` ont des identifiants textuels stables, des libellés et un ordre d’affichage. Une collection a aussi une description.
- `products` conserve l’identifiant textuel utilisé par React et le panier, le nom, la description, les deux références, les tailles et couleurs ordonnées, et l’indicateur de nouveauté. `price_fcfa` est un entier non négatif. Un brouillon peut avoir un prix inconnu.
- `product_images` conserve des références dans l’ordre d’affichage. Pour les nouvelles photos, renseigner l’URL HTTPS de livraison Cloudinary et le texte alternatif. L’API renvoie la première image. Les anciennes clés d’asset restent compatibles et le frontend les résout vers les URL Cloudinary correspondantes.
- Les vues publiques exposent les produits dont la date de publication est atteinte et qui disposent d’une image. Un prix est obligatoire pour fixer une date de publication. Les catégories et collections sont visibles dans l’API lorsqu’elles contiennent au moins un produit public.

Les migrations créent un catalogue vide. Pour la reprise des données, conserver les identifiants `1` à `8` de `src/data/products.ts` et `9` de la boutique ainsi que les trois identifiants de collections existants. Vérifier les images par référence, car certains visuels diffèrent entre accueil, boutique, recherche et collections. Les URL versionnées du catalogue de secours et des pages sont définies dans `src/data/photos.ts`. Valider les prix et la livraison des médias avant de renseigner `published_at`.

Les fichiers sont gérés dans le dossier Cloudinary `noura-aicha`. Les sous-dossiers `photos`, `archives` et `tests` contiennent respectivement les photos servies par la boutique, les anciens fichiers inutilisés et les images d’essai. Les archives et images d’essai utilisent la livraison authentifiée. PostgreSQL conserve les références et métadonnées. Une future interface d’administration pourra téléverser les fichiers via un flux Cloudinary signé après authentification et conserver l’identifiant Cloudinary si elle doit gérer les remplacements.

## Contrat HTTP

| Route | Réponse |
| --- | --- |
| `GET /health` | `200 {"status":"ok"}` lorsque le serveur HTTP répond. Cette sonde laisse Neon se mettre en veille. |
| `GET /api/v1/catalog` | Objet `products`, `categories`, `collections`, avec trois listes triées, y compris quand le catalogue est vide. La réponse est un instantané complet adapté au catalogue actuel. |
| `GET /api/v1/products/:id` | Un produit public, ou `404` si la référence est absente ou invisible. |

Le produit expose `id`, `name`, `description`, `price` en FCFA, `categoryId`, `category` (libellé), `collection` (identifiant), `isNew`, `sizes`, `colors` et `image` (`assetKey`, `url`, `alt`). Une catégorie expose `id` et `name`. Une collection expose également `description`.

Les requêtes avec paramètres imprévus ou identifiants mal formés renvoient `400`. Une origine non autorisée reçoit `403`. Une erreur PostgreSQL renvoie `503` avec `catalog_unavailable`. Chaque erreur HTTP renvoie un objet JSON avec un code `error`. La lecture du catalogue sert également à vérifier la santé de la connexion et des migrations.

## Frontend local et test PostgreSQL

À la racine du dépôt, renseigner `VITE_API_BASE_URL=http://localhost:3001` dans `.env.local`, lancer `npm ci` puis `npm run dev`. Autoriser l’origine exacte affichée par Vite dans `backend/.env`. Pour une prévisualisation Vercel, renseigner cette variable dans l’environnement **Preview** et inscrire l’origine de la prévisualisation dans `CORS_ORIGINS`.

Le frontend utilise les données embarquées si l’URL est absente ou si la première réponse du catalogue est vide, indisponible ou invalide. Un catalogue distant valide et non vide devient la source des produits et des filtres. Le panier reprend le produit affiché au moment de l’ajout et affiche les montants en FCFA.

`npm test` dans `backend/` vérifie le comportement HTTP. Pour exécuter également le test SQL, migrer une branche ou une base jetable vide, puis définir `TEST_DATABASE_URL` sur sa connexion directe avec droits d’écriture avant de lancer la suite. Les données d’essai sont ajoutées dans une transaction annulée à la fin du test.

## Service de test Render

Dans [Render](https://dashboard.render.com/web/new), créer un **Web Service** Free dédié à partir de la branche `codex/noura-catalog-backend` de `Uchiwa75567/noura-elegance`.

| Champ | Valeur |
| --- | --- |
| Name | `noura-aicha-catalog-dev` |
| Region | Frankfurt, comme le projet Neon de test |
| Root Directory | `backend` |
| Runtime | Node |
| Build Command | `npm ci --include=dev && npm run build` |
| Start Command | `npm start` |
| Health Check Path | `/health` |
| Auto-Deploy | Off |
| Environment | `NODE_VERSION=24`, `NODE_ENV=production`, `DATABASE_URL` du rôle de lecture sur `dev-catalog`, `CORS_ORIGINS` avec les origines de test. |

Déployer depuis la branche isolée. Appliquer d’abord `npm run migrate` sur `dev-catalog` depuis un environnement de confiance. Sur le plan Free, cette étape se fait avant le déploiement depuis le poste de travail, car la commande de pré-déploiement est réservée aux services éligibles. Vérifier ensuite `/health` et `/api/v1/catalog` sur l’URL du service.

[Configuration Node.js sur Render](https://render.com/docs/node-version) · [Cycle de déploiement Render](https://render.com/docs/deploys) · [Connexions Neon](https://neon.com/docs/connect/connection-pooling)

## Lots suivants

- Réglages de boutique et de livraison avec validation et historique des changements.
- Commandes et lignes de commande avec le prix FCFA figé côté serveur, les variantes, les statuts et l’idempotence. Les règles de livraison et le traitement des paiements devront faire l’objet de leur propre lot.
- Administration authentifiée pour les réglages, le catalogue et la publication avec rôles, journal d’audit et opérations Cloudinary après validation des médias.

## Essai local des commandes

La route `POST /api/v1/orders` est désactivée par défaut. Pour travailler localement, appliquez les migrations au PostgreSQL **jetable et local**, configurez `DATABASE_URL` et `LOCAL_CHECKOUT_DATABASE_URL` uniquement dans le processus de développement, et ajoutez l'origine exacte du frontend local à `CORS_ORIGINS`. Le serveur activé pour cet essai écoute uniquement sur `127.0.0.1` et refuse le démarrage en mode production avec ce réglage. Lancez le frontend en mode développement avec `VITE_API_BASE_URL` et `VITE_LOCAL_CHECKOUT_URL` qui pointent vers l'API locale. Utilisez exclusivement des coordonnées et des articles fictifs.

Le serveur lit les prix du catalogue publié et garde les commandes et paiements en attente. La livraison ne reçoit pas de prix inventé : son total reste indisponible avant validation des frais.

Pour le test HTTP réel, démarrez un PostgreSQL local vide et jetable, puis fournissez son URL par `NOURA_LOCAL_ORDER_TEST_URL` à `npm test` dans le dossier backend. Le test applique les migrations et ses données fictives dans une transaction annulée à la fin. L'accès public au catalogue existant n'est pas modifié et son rôle ne reçoit aucun accès aux commandes.

Pour consulter ces commandes fictives, configurez aussi `LOCAL_ADMIN_TEST_TOKEN` dans le processus API : une valeur aléatoire base64url de 43 caractères (32 octets). Ce jeton interne reste en mémoire ; il n'est jamais saisi dans l'interface. Le lanceur crée une empreinte salée de mot de passe local et affiche uniquement les identifiants de connexion de démonstration dans le terminal. Cet écran de test n'est pas un compte propriétaire ni une méthode de connexion à déployer.

Dans ce même environnement local, /admin propose la gestion du catalogue : catégories et collections (suppression seulement si inutilisées), produits (retrait sans effacer les références), prix en FCFA et URL de photo du dossier Cloudinary Noura. Les routes protégées /api/v1/admin/catalog ne sont pas disponibles sur le serveur public. Le code de test reste en mémoire du formulaire jusqu’à sa fermeture ; aucun téléversement ou suppression Cloudinary ne se fait par ces routes.

## Démonstration locale interactive

Depuis la racine de cette copie de travail, avec Docker Desktop lancé et les dépendances déjà installées :

```powershell
node local-browser-check.mjs --demo
```

Ce script compile l'API, crée une base PostgreSQL jetable, applique les migrations 001–004 et ajoute trois produits fictifs et trois commandes de démonstration. Il affiche les URL locales de la boutique, du panier et de l'admin (ports libres choisis automatiquement), ainsi que l'adresse admin fictive et son mot de passe temporaire. Gardez le mot de passe dans votre terminal, ne le partagez pas. Les commandes et paiements restent fictifs. Appuyez sur Entrée pour arrêter les deux serveurs et supprimer la base de démo. Ne saisissez pas de données de vrais clients. Aucun accès distant ni compte administrateur de production n'est créé.

Pour vérifier le démarrage sans afficher le mot de passe : `node local-browser-check.mjs --check-demo`. Pour rejouer le test navigateur mobile automatique : `node local-browser-check.mjs`. Les essais passent sur Edge et PostgreSQL 16 local ; la démonstration nécessite Docker Desktop.
