# PGA Guardian

PGA Guardian est une PWA personnelle iOS-first qui centralise des recherches d’annonces, détecte les nouveaux résultats côté serveur et envoie des notifications Web Push même lorsque l’iPhone est verrouillé.

Le catalogue est collecté par le provider Vinted Playwright Stealth autorisé. Aucun provider simulé n’est disponible au runtime.

## Ce qui est livré

- React 19, TypeScript, Vite, Tailwind CSS, TanStack Query persistant dans IndexedDB et Zustand.
- PWA plein écran, safe areas, dark mode, pull-to-refresh, carrousel photo, feed offline et mise à jour contrôlée du service worker.
- Icônes 180/192/512/1024, variante maskable et dix splash screens clair/sombre pour la famille iPhone 17 et des tailles récentes.
- Backend Bun/Elysia servant l’API, le build statique et un worker permanent.
- Baseline silencieuse, déduplication, dates de publication, leases PostgreSQL, backoff, outbox et notifications groupées.
- Web Push standard VAPID avec payload déclaratif et repli Service Worker.
- Comptes e-mail/mot de passe Supabase, inscription avec confirmation e-mail, compte administrateur historique, sessions opaques révocables en cookie `HttpOnly`, limitation de débit et RLS.
- Isolation complète par compte : recherches, feed, réglages, notifications push, métriques et caches hors ligne. Un nouveau compte démarre vide.
- Provider Vinted Playwright Stealth limité globalement à une navigation toutes les 20 secondes.
- Tests Vitest/Playwright, Dockerfile, Railway et GitHub Actions.

## Démarrage en cinq minutes

Prérequis : Bun 1.3.3 ou supérieur. Le provider Playwright demande aussi Node.js 20 ou supérieur ; l’image Docker le fournit déjà. Sur Windows :

```powershell
powershell -c "irm bun.sh/install.ps1|iex"
```

Puis :

```powershell
Copy-Item .env.example .env
bun install
bun run dev
```

Renseignez d’abord les clés Supabase, le code administrateur de secours et la confirmation d’autorisation Vinted dans `.env`, puis ouvrez `http://localhost:5173`.

Commandes utiles :

```powershell
bun run test
bun run typecheck
bun run build
bun run check
```

## Passage à Supabase

1. Le dépôt est lié au projet Supabase `botVinted` (`eu-central-1`) via `supabase/config.toml`.
2. Les migrations versionnées de `supabase/migrations` sont déjà appliquées au projet distant. Pour un autre projet, utilisez `supabase db push`.
3. Créez le profil administrateur une seule fois avec `OWNER_EMAIL`, puis recopiez l’UUID affiché dans `OWNER_ID`. La migration multi-compte rattache toutes les recherches déjà présentes à ce profil.
4. Générez le code administrateur de secours avec `bun run access:generate`. Conservez le code lisible dans votre gestionnaire de mots de passe et placez uniquement son hash dans `.env`.
5. Activez les inscriptions e-mail et la confirmation e-mail dans Supabase Auth. Les valeurs locales correspondantes sont déjà déclarées dans `supabase/config.toml`.
6. Renseignez `.env` :

```dotenv
APP_URL=https://guardian.example.com
SERVER_URL=https://guardian.example.com
OWNER_EMAIL=vous@example.com
OWNER_ID=uuid-affiché-par-owner-create
OWNER_ACCESS_CODE_HASH=sha256-généré-par-access-generate
SUPABASE_URL=https://votre-projet.supabase.co
SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
SUPABASE_SECRET_KEY=sb_secret_...
CATALOG_PROVIDER=vinted-playwright
VINTED_AUTHORIZATION_CONFIRMED=true
VINTED_HEADLESS=true
VINTED_MIN_INTERVAL_SECONDS=20
PROVIDER_TIMEOUT_SECONDS=60
POLL_INTERVAL_SECONDS=20
```

Créez ensuite l’administrateur :

```powershell
bun run owner:create
bun run access:generate
```

La clé Supabase secrète ne doit jamais être exposée dans le navigateur. La clé publiable sert uniquement au backend pour vérifier les identifiants Supabase ; `/api/config` ne renvoie ni URL Supabase, ni clé API. Les mots de passe et jetons Supabase ne sont jamais conservés dans la PWA : après authentification, l’API émet sa propre session opaque `HttpOnly`. Une ancienne clé `SUPABASE_SERVICE_ROLE_KEY` reste acceptée uniquement pour faciliter une migration depuis les projets legacy.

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
4. Connectez-vous avec votre e-mail et votre mot de passe, ou créez un compte. Le code de secours reste réservé à l’administrateur.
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
  getFilterDefinitions(market: string): Promise<VintedFilterCatalog>;
  searchBrands(market: string, query: string): Promise<VintedBrandOption[]>;
  baseline(search: SavedSearch): Promise<ProviderSearchResult>;
  search(search: SavedSearch, cursor?: string): Promise<ProviderSearchResult>;
  close?(): Promise<void>;
}
```

Chaque annonce doit fournir un identifiant externe stable, `publishedAt`, une URL HTTPS et une politique `mediaCacheAllowed`. Le catalogue de filtres est récupéré dynamiquement depuis Vinted France : arborescence complète des catégories, groupes de tailles et couleurs. La recherche de marques interroge aussi le catalogue Vinted à la demande.

### Provider Vinted Playwright Stealth

Le provider lance Chromium avec `playwright-extra` et `puppeteer-extra-plugin-stealth` dans un petit processus Node isolé. Il conserve un contexte entre les collectes, ferme proprement Chromium à l’arrêt, refuse toute navigation hors de `https://www.vinted.fr/catalog` et n’exécute aucun solveur CAPTCHA. Les médias Vinted sont référencés mais marqués non copiables (`mediaCacheAllowed: false`). Comme les cartes catalogue n’exposent pas une date fiable, `publishedAt` correspond à la première observation ; la baseline et l’identifiant Vinted stable évitent de notifier les annonces déjà présentes.

Pour l’activer :

```dotenv
CATALOG_PROVIDER=vinted-playwright
VINTED_AUTHORIZATION_CONFIRMED=true
VINTED_HEADLESS=true
VINTED_MIN_INTERVAL_SECONDS=20
VINTED_NAVIGATION_TIMEOUT_SECONDS=25
VINTED_MAX_ITEMS=100
VINTED_MAX_SESSION_NAVIGATIONS=30
VINTED_MAX_SESSION_MINUTES=20
PROVIDER_TIMEOUT_SECONDS=60
POLL_INTERVAL_SECONDS=20
```

Une valeur `VINTED_MIN_INTERVAL_SECONDS` inférieure à 20 est automatiquement relevée. Le séquenceur est partagé par toutes les recherches du processus : plusieurs radars sont donc servis successivement, jamais en rafale. Les mots-clés, la catégorie, les marques, les tailles, l’état, les couleurs et les bornes de prix sont envoyés avec les identifiants et paramètres natifs du catalogue Vinted. Chromium est recyclé après 30 navigations ou 20 minutes et redémarré automatiquement après un crash de renderer ou un timeout.

La cadence de 20 secondes suit la limite autorisée. Le worker mesure la durée de collecte et la latence p50/p95, applique un timeout configurable et un backoff jusqu’à 15 minutes.

## Déploiement Railway

Le dépôt local est déjà lié dans la CLI au projet Railway `pga-guardian`, service `guardian`, domaine `https://guardian-production-d0fc.up.railway.app`. La région d’exécution est Amsterdam (`europe-west4-drams3a`). Si une version de la CLI crée un dossier `.railway/`, il reste volontairement ignoré par Git.

1. Connectez Railway avec `npx @railway/cli login`, puis liez/créez le projet avec la CLI ou poussez le dépôt sur un hébergement Git.
2. Railway détecte `railway.toml` et construit le Dockerfile multi-stage.
3. Ajoutez toutes les variables de production. Réglez `APP_URL` et `SERVER_URL` sur le domaine Railway ou votre domaine personnalisé.
4. Utilisez une instance toujours active. Le worker ne doit pas être mis en veille.
5. Conservez une seule réplique initialement. Les leases PostgreSQL rendent néanmoins les collectes sûres si plusieurs workers sont lancés.
6. Vérifiez `/health/live`, `/health/ready`, puis le tableau de santé dans la PWA.

Après avoir placé `OWNER_ID`, `OWNER_ACCESS_CODE_HASH` et `SUPABASE_SECRET_KEY` dans le `.env` local, une seule commande injecte les secrets et déploie sans les afficher :

```powershell
bun run owner:create
bun run deploy:railway
```

Sur le palier gratuit, Railway peut refuser de programmer un build pendant les heures de pointe avant même d’exécuter le Dockerfile. Relancez alors la même commande hors de cette fenêtre ou activez un plan permettant les déploiements continus.

Le serveur Elysia sert la PWA et l’API sous la même origine. Les headers CSP, HSTS, Referrer-Policy, Permissions-Policy et `nosniff` sont appliqués par le backend.

## Données et sécurité

- Toutes les tables personnelles restent protégées par RLS. L’API déduit systématiquement `owner_id` de la session vérifiée ; aucun identifiant envoyé par le client ne décide de l’accès aux données.
- La migration multi-compte attribue les recherches et leurs données dérivées existantes à l’unique profil `is_admin`. Les profils créés ensuite ne reçoivent qu’une ligne de préférences vide.
- Le code administrateur de secours n’est stocké côté serveur que sous forme de SHA-256. La comparaison est constante et les tentatives sont limitées.
- Chaque connexion crée un jeton aléatoire opaque dont seul le hash est conservé dans Supabase. Le verrouillage révoque réellement la session et empêche la réutilisation de l’ancien cookie.
- Le cookie de session est `HttpOnly`, `SameSite=Strict`, `Secure` en production et n’est donc ni lisible ni modifiable par le JavaScript de la PWA.
- Les comptes standards sont limités à 20 recherches actives et l’administrateur à 100 afin de protéger la capacité du collecteur.
- Les fonctions de claim ne sont exécutables que par `service_role`.
- Les abonnements push expirés sont supprimés après une réponse 404/410.
- Les logs sont structurés et n’incluent ni JWT, ni clés push, ni description complète d’annonce.
- Le feed conserve 7 jours côté serveur. Les 500 annonces les plus récentes peuvent rester consultables hors ligne.
- Les médias Vinted ne sont jamais copiés dans un stockage durable par le provider.
- La déconnexion retire l’abonnement push du compte, efface IndexedDB et les caches privés. Les clés de cache du Service Worker sont en plus cloisonnées par identifiant de compte.

## Structure

```text
apps/web/src/app/         Routage et composition du shell React
apps/web/src/components/  Composants UI partagés (navigation, carrousel, feedback)
apps/web/src/features/    Écrans métier isolés : feed, recherches, articles, réglages
apps/web/src/lib/         Formatage et primitives d’animation sans dépendance métier
apps/web/src/styles/      Couches CSS ordonnées ; styles.css reste le point d’entrée
apps/server/              API Elysia, repositories, worker et Web Push
packages/contracts/       Types et validations partagés
packages/catalog-provider/ Contrat, filtres, matching, parsing et provider Vinted
supabase/migrations/      Schéma, index, RLS, Realtime et fonctions de claim
assets/                   Source vectorielle originale de l’icône
scripts/                  Assets Apple, VAPID et création de l’administrateur
e2e/                      Parcours Playwright
```

Les fichiers d’entrée (`App.tsx`, `styles.css` et
`packages/catalog-provider/src/index.ts`) ne contiennent que la composition et
les exports publics. Les implémentations restent rangées par responsabilité afin
qu’une modification d’écran, de style ou de collecte ne fasse pas grossir un
fichier central.

## Validation sur appareil réel

Avant un usage quotidien, vérifiez sur un vrai iPhone 17/iOS 26 : splash clair/sombre, plein écran, Dynamic Island et safe areas, installation, inscription/confirmation e-mail, connexion administrateur, changement de compte, persistance de session, permission push, réception écran verrouillé, clic profond, mode Concentration, 4G dégradée, consultation hors ligne, retour réseau et mise à jour de la PWA.

Le Web Push nécessite iOS 16.4 minimum et une installation sur l’écran d’accueil. Il n’exige pas de compte Apple Developer.
