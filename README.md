# PGA Guardian

PGA Guardian est une PWA personnelle iOS-first qui centralise des recherches d’annonces, détecte les nouveaux résultats côté serveur et envoie des notifications Web Push même lorsque l’iPhone est verrouillé.

Le dépôt inclut une démonstration complète et déterministe. Il ne contient volontairement aucun scraper ni mécanisme de contournement anti-bot : les conditions Vinted interdisent l’utilisation de bots, scrapers et crawlers. Le passage en production nécessite une source de données autorisée implémentant `CatalogProvider`.

## Ce qui est livré

- React 19, TypeScript, Vite, Tailwind CSS, TanStack Query persistant dans IndexedDB et Zustand.
- PWA plein écran, safe areas, dark mode, pull-to-refresh, swipe, carousel, feed offline et mise à jour contrôlée du service worker.
- Icônes 180/192/512/1024, variante maskable et dix splash screens clair/sombre pour la famille iPhone 17 et des tailles récentes.
- Backend Bun/Elysia servant l’API, le build statique et un worker permanent.
- Baseline silencieuse, déduplication, dates de publication, leases PostgreSQL, backoff, outbox et notifications groupées.
- Web Push standard VAPID avec payload déclaratif et repli Service Worker.
- Supabase Auth par OTP email, PostgreSQL, RLS, Realtime et migration complète.
- Provider mock avec annonces progressives, rafales, doublons, retard et panne facultative.
- Tests Vitest/Playwright, Dockerfile, Railway et GitHub Actions.

## Démarrage en cinq minutes

Prérequis : Bun 1.3.3 ou supérieur. Sur Windows :

```powershell
powershell -c "irm bun.sh/install.ps1|iex"
```

Puis :

```powershell
Copy-Item .env.example .env
bun install
bun run dev
```

Ouvrez `http://localhost:5173`. Le mode démo est activé par défaut, ne demande pas de compte et crée un premier radar. Le worker révèle de nouvelles annonces toutes les 20 secondes afin de rendre la chaîne observable rapidement.

Commandes utiles :

```powershell
bun run test
bun run typecheck
bun run build
bun run check
```

## Passage à Supabase

1. Créez un projet Supabase dans une région proche du worker Railway.
2. Exécutez `supabase/migrations/202607180001_initial_schema.sql` dans le SQL Editor, ou utilisez `supabase db push` avec la CLI.
3. Dans Authentication, désactivez les inscriptions publiques. Le client utilise déjà `shouldCreateUser: false`.
4. Dans le modèle d’email Magic Link, remplacez le lien par un code visible avec `{{ .Token }}` afin que le code puisse être saisi dans la PWA installée.
5. Configurez un SMTP personnalisé pour un envoi OTP fiable en production.
6. Renseignez `.env` :

```dotenv
DEMO_MODE=false
APP_URL=https://guardian.example.com
SERVER_URL=https://guardian.example.com
OWNER_EMAIL=vous@example.com
SUPABASE_URL=https://votre-projet.supabase.co
SUPABASE_ANON_KEY=...
SUPABASE_SERVICE_ROLE_KEY=...
CATALOG_PROVIDER=mock
POLL_INTERVAL_SECONDS=60
```

Créez ensuite le propriétaire :

```powershell
bun run owner:create
```

La service-role ne doit jamais être exposée dans le navigateur. Seules l’URL Supabase et la clé anon sont renvoyées par `/api/config`.

## Web Push sur iPhone

Générez les clés VAPID :

```powershell
bun run vapid:generate
```

Copiez les deux valeurs dans `.env`, avec une identité de contact :

```dotenv
VAPID_SUBJECT=mailto:vous@example.com
VAPID_PUBLIC_KEY=...
VAPID_PRIVATE_KEY=...
```

Sur l’iPhone 17 :

1. Ouvrez le domaine HTTPS dans Safari.
2. Touchez Partager, puis **Sur l’écran d’accueil** et laissez **Ouvrir comme app web** activé.
3. Ouvrez PGA Guardian depuis son icône.
4. Connectez-vous avec le code email.
5. Ouvrez Réglages, puis touchez **Activer** dans Web Push iPhone.
6. Envoyez une notification de test et verrouillez l’iPhone.

La demande d’autorisation doit obligatoirement suivre ce toucher utilisateur. Les actions personnalisées et la grande image peuvent être ignorées selon la présentation choisie par iOS ; le toucher principal et le badge restent le parcours garanti. Les notifications sont gérées par les réglages iOS et les modes Concentration.

Safari iOS ne fournit ni Periodic Background Sync, ni Battery Status API, ni Vibration API. Le polling critique est donc exclusivement serveur et la PWA n’effectue aucun polling de catalogue en arrière-plan.

## Brancher une source autorisée

Implémentez `CatalogProvider` dans `packages/catalog-provider` :

```ts
interface CatalogProvider {
  readonly name: string;
  healthCheck(): Promise<ProviderHealth>;
  getFilterDefinitions(market: string): Promise<FilterDefinition[]>;
  baseline(search: SavedSearch): Promise<ProviderSearchResult>;
  search(search: SavedSearch, cursor?: string): Promise<ProviderSearchResult>;
}
```

Chaque annonce doit fournir un identifiant externe stable, `publishedAt`, une URL HTTPS et une politique `mediaCacheAllowed`. Les filtres exposés par `getFilterDefinitions` construisent automatiquement le formulaire mobile. Une source live qui ne garantit pas l’identifiant ou la date ne doit pas être activée.

La cadence de 60 secondes est un objectif conditionné par les limites contractuelles du fournisseur. Le worker mesure la durée de collecte et la latence p50/p95, applique une fenêtre de recouvrement, un timeout de 15 secondes et un backoff jusqu’à 15 minutes.

## Déploiement Railway

1. Poussez le dépôt sur un hébergement Git et créez un projet Railway depuis ce dépôt.
2. Railway détecte `railway.toml` et construit le Dockerfile multi-stage.
3. Ajoutez toutes les variables de production. Réglez `APP_URL` et `SERVER_URL` sur le domaine Railway ou votre domaine personnalisé.
4. Utilisez une instance toujours active. Le worker ne doit pas être mis en veille.
5. Conservez une seule réplique initialement. Les leases PostgreSQL rendent néanmoins les collectes sûres si plusieurs workers sont lancés.
6. Vérifiez `/health/live`, `/health/ready`, puis le tableau de santé dans la PWA.

Le serveur Elysia sert la PWA et l’API sous la même origine. Les headers CSP, HSTS, Referrer-Policy, Permissions-Policy et `nosniff` sont appliqués par le backend.

## Données et sécurité

- Toutes les tables personnelles sont protégées par RLS avec `auth.uid()`.
- Les fonctions de claim ne sont exécutables que par `service_role`.
- Les abonnements push expirés sont supprimés après une réponse 404/410.
- Les logs sont structurés et n’incluent ni JWT, ni clés push, ni description complète d’annonce.
- Le feed conserve 90 jours côté serveur. Les 500 annonces les plus récentes peuvent rester consultables hors ligne.
- Seuls les médias explicitement autorisés peuvent être copiés dans un stockage durable ; le mock utilise des illustrations locales originales.
- La déconnexion efface la session, IndexedDB et les caches de la PWA.

## Structure

```text
apps/web/                 PWA React, manifest, service worker et interface iPhone
apps/server/              API Elysia, repositories, worker et Web Push
packages/contracts/       Types et validations partagés
packages/catalog-provider/Contrat provider, matching et provider mock
supabase/migrations/      Schéma, index, RLS, Realtime et fonctions de claim
assets/                   Source vectorielle originale de l’icône
scripts/                  Assets Apple, VAPID et création du propriétaire
e2e/                      Parcours Playwright
```

## Validation sur appareil réel

Avant un usage quotidien, vérifiez sur un vrai iPhone 17/iOS 26 : splash clair/sombre, plein écran, Dynamic Island et safe areas, installation, OTP, permission push, réception écran verrouillé, clic profond, mode Concentration, 4G dégradée, consultation hors ligne, retour réseau et mise à jour de la PWA.

Le Web Push nécessite iOS 16.4 minimum et une installation sur l’écran d’accueil. Il n’exige pas de compte Apple Developer.
