import { describe, expect, it } from "vitest";
import type { CatalogProvider } from "@pga/catalog-provider";
import type { CatalogItem, SavedSearch } from "@pga/contracts";
import { MemoryAccountAuth } from "./account-auth";
import { createApp } from "./app";
import { loadConfig } from "./config";
import { MemoryRepository } from "./memory-repository";

const ADMIN_ID = "1f64ef77-8f92-4a7c-a89c-bf8024b26d60";
const ADMIN_EMAIL = "admin@vintbot.test";
const ADMIN_PASSWORD = "Admin1234.";

function adminAccountAuth() {
  return new MemoryAccountAuth([
    { id: ADMIN_ID, email: ADMIN_EMAIL, password: ADMIN_PASSWORD }
  ]);
}

async function signInAdmin(app: ReturnType<typeof createApp>["app"], origin: string): Promise<string> {
  const response = await app.handle(new Request(`${origin}/api/auth/session`, {
    method: "POST",
    headers: { "content-type": "application/json", origin },
    body: JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD })
  }));
  expect(response.status).toBe(200);
  return response.headers.get("set-cookie")!.split(";")[0]!;
}

class TestCatalogProvider implements CatalogProvider {
  readonly name = "test";
  async healthCheck() { return { ok: true, name: this.name, latencyMs: 1 }; }
  async getFilterDefinitions() { return { categories: [], sizeGroups: [], conditions: [], colors: [], fetchedAt: new Date().toISOString() }; }
  async searchBrands() { return []; }
  async baseline(_search: SavedSearch) { return { items: [], fetchedAt: new Date().toISOString() }; }
  async search(_search: SavedSearch) { return { items: [], fetchedAt: new Date().toISOString() }; }
}

class SellerCatalogProvider extends TestCatalogProvider {
  sellerRequests = 0;

  async getItemSellerDetails() {
    this.sellerRequests += 1;
    return { sellerName: "vendeuse_test", sellerRating: 4.9, sellerReviewCount: 128 };
  }
}

class GalleryCatalogProvider extends TestCatalogProvider {
  galleryRequests = 0;

  async getItemImages() {
    this.galleryRequests += 1;
    return [
      { url: "https://images1.vinted.net/t/photo-1/f800/image.webp", width: 800, height: 600 },
      { url: "https://images1.vinted.net/t/photo-2/f800/image.webp", width: 600, height: 800 }
    ];
  }
}

function testApp() {
  const config = {
    ...loadConfig(), appUrl: "http://localhost:5173", serverUrl: "http://localhost:3000",
    ownerId: ADMIN_ID
  };
  return createApp({
    config,
    repository: new MemoryRepository(config.ownerId),
    accountAuth: adminAccountAuth(),
    provider: new TestCatalogProvider(),
    startWorker: false
  });
}

function protectedTestApp() {
  const config = {
    ...loadConfig(),
    appUrl: "https://guardian.example.test",
    serverUrl: "https://guardian.example.test",
    ownerId: ADMIN_ID
  };
  return createApp({
    config,
    repository: new MemoryRepository(config.ownerId),
    accountAuth: adminAccountAuth(),
    provider: new TestCatalogProvider(),
    startWorker: false
  });
}

describe("API PGA", () => {
  it("crée une recherche validée", async () => {
    const { app } = testApp();
    const cookie = await signInAdmin(app, "http://localhost:5173");
    const response = await app.handle(new Request("http://localhost/api/searches", {
      method: "POST", headers: { "content-type": "application/json", origin: "http://localhost:5173", cookie },
      body: JSON.stringify({ name: "Mérinos", query: "pull", includeTerms: [], excludeTerms: [], includeMode: "all", market: "FR", enabled: true, color: "#54D6B7", filters: { category: "79", brands: [], sizes: [], conditions: [], colors: [], materials: [], currency: "EUR", providerSpecific: {} } })
    }));
    expect(response.status).toBe(201);
    expect((await response.json() as { name: string }).name).toBe("Mérinos");
  });

  it("active et désactive une recherche sans effacer ses filtres", async () => {
    const config = {
      ...loadConfig(), appUrl: "http://localhost:5173", serverUrl: "http://localhost:3000",
      ownerId: ADMIN_ID
    };
    const repository = new MemoryRepository(config.ownerId);
    const { app } = createApp({ config, repository, accountAuth: adminAccountAuth(), provider: new TestCatalogProvider(), startWorker: false });
    const cookie = await signInAdmin(app, "http://localhost:5173");
    const filters = {
      category: "79",
      brands: ["53"],
      sizes: ["4"],
      conditions: ["very_good"],
      colors: ["12"],
      materials: [],
      minPrice: 15,
      maxPrice: 80,
      currency: "EUR",
      providerSpecific: {
        categoryLabel: "Vestes",
        brandLabels: { "53": "Nike" },
        sizeLabels: { "4": "M" }
      }
    };
    const search = await repository.createSearch(config.ownerId, {
      name: "Vestes Nike", query: "nike", includeTerms: [], includeMode: "all", excludeTerms: [],
      market: "FR", enabled: true, color: "#54D6B7", filters
    });

    for (const enabled of [false, true]) {
      const response = await app.handle(new Request(`http://localhost/api/searches/${search.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json", origin: "http://localhost:5173", cookie },
        body: JSON.stringify({ enabled })
      }));
      expect(response.status).toBe(200);
      const updated = await response.json() as SavedSearch;
      expect(updated.enabled).toBe(enabled);
      expect(updated.filters).toEqual(filters);
      expect(updated.name).toBe("Vestes Nike");
      expect(updated.query).toBe("nike");
    }
  });

  it("refuse une origine inconnue", async () => {
    const { app } = testApp();
    const response = await app.handle(new Request("http://localhost/api/searches", {
      method: "POST", headers: { "content-type": "application/json", origin: "https://evil.example" }, body: "{}"
    }));
    expect(response.status).toBe(403);
  });

  it("protège les données avec une session de compte persistante et refuse l’ancien code", async () => {
    const { app } = protectedTestApp();
    const anonymous = await app.handle(new Request("https://guardian.example.test/api/searches"));
    expect(anonymous.status).toBe(401);

    const legacyCode = await app.handle(new Request("https://guardian.example.test/api/auth/session", {
      method: "POST",
      headers: { "content-type": "application/json", origin: "https://guardian.example.test" },
      body: JSON.stringify({ code: "PGA-WRONG-CODE-0000" })
    }));
    expect(legacyCode.status).toBe(400);

    const rejected = await app.handle(new Request("https://guardian.example.test/api/auth/session", {
      method: "POST",
      headers: { "content-type": "application/json", origin: "https://guardian.example.test" },
      body: JSON.stringify({ email: ADMIN_EMAIL, password: "incorrect" })
    }));
    expect(rejected.status).toBe(401);

    const unlocked = await app.handle(new Request("https://guardian.example.test/api/auth/session", {
      method: "POST",
      headers: { "content-type": "application/json", origin: "https://guardian.example.test" },
      body: JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD })
    }));
    expect(unlocked.status).toBe(200);
    const cookie = unlocked.headers.get("set-cookie");
    expect(cookie).toContain("pga_owner_session=");
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Strict");
    expect(cookie).not.toContain(ADMIN_PASSWORD);

    const authenticated = await app.handle(new Request("https://guardian.example.test/api/searches", {
      headers: { cookie: cookie!.split(";")[0]! }
    }));
    expect(authenticated.status).toBe(200);

    const locked = await app.handle(new Request("https://guardian.example.test/api/auth/session", {
      method: "DELETE",
      headers: { origin: "https://guardian.example.test", cookie: cookie!.split(";")[0]! }
    }));
    expect(locked.status).toBe(200);
    expect(locked.headers.get("set-cookie")).toContain("Max-Age=0");

    const replay = await app.handle(new Request("https://guardian.example.test/api/searches", {
      headers: { cookie: cookie!.split(";")[0]! }
    }));
    expect(replay.status).toBe(401);
  });

  it("crée des comptes vierges et interdit tout accès croisé", async () => {
    const adminId = "1f64ef77-8f92-4a7c-a89c-bf8024b26d60";
    const aliceId = "67bf8598-cbad-43c2-a032-476f36624033";
    const bobId = "8536693e-dde1-4bb0-92cd-4338aac0f7a2";
    const config = {
      ...loadConfig(),
      appUrl: "http://localhost:5173",
      serverUrl: "http://localhost:3000",
      ownerId: adminId
    };
    const repository = new MemoryRepository(adminId);
    const accountAuth = new MemoryAccountAuth([
      { id: adminId, email: ADMIN_EMAIL, password: ADMIN_PASSWORD },
      { id: aliceId, email: "alice@example.test", password: "alice-pass-123" },
      { id: bobId, email: "bob@example.test", password: "bob-pass-12345" }
    ]);
    const { app } = createApp({ config, repository, accountAuth, provider: new TestCatalogProvider(), startWorker: false });

    const login = async (email: string, password: string) => {
      const response = await app.handle(new Request("http://localhost/api/auth/session", {
        method: "POST",
        headers: { "content-type": "application/json", origin: config.appUrl },
        body: JSON.stringify({ email, password })
      }));
      expect(response.status).toBe(200);
      return response.headers.get("set-cookie")!.split(";")[0]!;
    };

    const aliceCookie = await login("alice@example.test", "alice-pass-123");
    const aliceEmpty = await app.handle(new Request("http://localhost/api/searches", { headers: { cookie: aliceCookie } }));
    expect(await aliceEmpty.json()).toEqual([]);

    const created = await app.handle(new Request("http://localhost/api/searches", {
      method: "POST",
      headers: { "content-type": "application/json", origin: config.appUrl, cookie: aliceCookie },
      body: JSON.stringify({
        name: "Recherche Alice", query: "veste", includeTerms: [], excludeTerms: [], includeMode: "all",
        market: "FR", enabled: true, color: "#54D6B7",
        filters: { category: "79", brands: [], sizes: [], conditions: [], colors: [], materials: [], currency: "EUR", providerSpecific: {} }
      })
    }));
    expect(created.status).toBe(201);
    const aliceSearch = await created.json() as SavedSearch;

    const bobCookie = await login("bob@example.test", "bob-pass-12345");
    const bobEmpty = await app.handle(new Request("http://localhost/api/searches", { headers: { cookie: bobCookie } }));
    expect(await bobEmpty.json()).toEqual([]);
    const crossAccountUpdate = await app.handle(new Request(`http://localhost/api/searches/${aliceSearch.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json", origin: config.appUrl, cookie: bobCookie },
      body: JSON.stringify({ enabled: false })
    }));
    expect(crossAccountUpdate.status).toBe(404);

    const tooShort = await app.handle(new Request("http://localhost/api/auth/register", {
      method: "POST",
      headers: { "content-type": "application/json", origin: config.appUrl, "x-forwarded-for": "short-password" },
      body: JSON.stringify({
        email: "court@example.test",
        password: "Ami123.",
        passwordConfirmation: "Ami123."
      })
    }));
    expect(tooShort.status).toBe(400);

    const registration = await app.handle(new Request("http://localhost/api/auth/register", {
      method: "POST",
      headers: { "content-type": "application/json", origin: config.appUrl, "x-forwarded-for": "new-friend" },
      body: JSON.stringify({
        email: "nouveau@example.test",
        password: "Ami1234.",
        passwordConfirmation: "Ami1234."
      })
    }));
    expect(registration.status).toBe(201);
    const newCookie = registration.headers.get("set-cookie")!.split(";")[0]!;
    const newAccountSearches = await app.handle(new Request("http://localhost/api/searches", { headers: { cookie: newCookie } }));
    expect(await newAccountSearches.json()).toEqual([]);

    const adminCookieResponse = await app.handle(new Request("http://localhost/api/auth/session", {
      method: "POST",
      headers: { "content-type": "application/json", origin: config.appUrl, "x-forwarded-for": "admin" },
      body: JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD })
    }));
    const adminSearches = await app.handle(new Request("http://localhost/api/searches", {
      headers: { cookie: adminCookieResponse.headers.get("set-cookie")!.split(";")[0]! }
    }));
    expect((await adminSearches.json() as SavedSearch[]).map((search) => search.name)).toContain("Vestes & pépites");
    expect((await repository.listSearches(aliceId)).map((search) => search.name)).toEqual(["Recherche Alice"]);
  });

  it("récupère puis met en cache la note du vendeur à l’ouverture d’une annonce", async () => {
    const config = {
      ...loadConfig(), appUrl: "http://localhost:5173", serverUrl: "http://localhost:3000",
      ownerId: ADMIN_ID
    };
    const repository = new MemoryRepository(config.ownerId);
    const provider = new SellerCatalogProvider();
    const { app } = createApp({ config, repository, accountAuth: adminAccountAuth(), provider, startWorker: false });
    const cookie = await signInAdmin(app, "http://localhost:5173");
    const search = await repository.createSearch(config.ownerId, {
      name: "Vestes", query: "", includeTerms: [], includeMode: "all", excludeTerms: [],
      market: "FR", enabled: true, color: "#54D6B7",
      filters: { category: "79", brands: [], sizes: [], conditions: [], colors: [], materials: [], currency: "EUR", providerSpecific: {} }
    });
    const item: CatalogItem = {
      provider: "test", externalId: "seller-rating", market: "FR", title: "Veste",
      description: "", price: 40, currency: "EUR", url: "https://www.vinted.fr/items/123456-veste",
      images: [], publishedAt: new Date().toISOString(), mediaCacheAllowed: false
    };
    await repository.persistProviderItems(search, [item], false);
    const itemId = (await repository.getFeed(config.ownerId, { range: "all", limit: 20 })).items[0]!.id;

    const first = await app.handle(new Request(`http://localhost/api/items/${itemId}/seller`, { headers: { cookie } }));
    expect(await first.json()).toEqual({ sellerName: "vendeuse_test", sellerRating: 4.9, sellerReviewCount: 128 });
    const second = await app.handle(new Request(`http://localhost/api/items/${itemId}/seller`, { headers: { cookie } }));
    expect(await second.json()).toEqual({ sellerName: "vendeuse_test", sellerRating: 4.9, sellerReviewCount: 128 });
    expect(provider.sellerRequests).toBe(1);
  });

  it("récupère puis met en cache la galerie complète d’une annonce", async () => {
    const config = {
      ...loadConfig(), appUrl: "http://localhost:5173", serverUrl: "http://localhost:3000",
      ownerId: ADMIN_ID
    };
    const repository = new MemoryRepository(config.ownerId);
    const provider = new GalleryCatalogProvider();
    const { app } = createApp({ config, repository, accountAuth: adminAccountAuth(), provider, startWorker: false });
    const cookie = await signInAdmin(app, "http://localhost:5173");
    const search = await repository.createSearch(config.ownerId, {
      name: "Vestes", query: "", includeTerms: [], includeMode: "all", excludeTerms: [],
      market: "FR", enabled: true, color: "#54D6B7",
      filters: { category: "79", brands: [], sizes: [], conditions: [], colors: [], materials: [], currency: "EUR", providerSpecific: {} }
    });
    await repository.persistProviderItems(search, [{
      provider: "test", externalId: "gallery", market: "FR", title: "Veste",
      description: "", price: 40, currency: "EUR", url: "https://www.vinted.fr/items/123456-veste",
      images: [{ url: "https://images1.vinted.net/t/photo-1/310x430/image.webp" }],
      publishedAt: new Date().toISOString(), mediaCacheAllowed: false
    }], false);
    const itemId = (await repository.getFeed(config.ownerId, { range: "all", limit: 20 })).items[0]!.id;

    const first = await app.handle(new Request(`http://localhost/api/items/${itemId}/gallery`, { headers: { cookie } }));
    expect((await first.json() as { images: unknown[] }).images).toHaveLength(2);
    const second = await app.handle(new Request(`http://localhost/api/items/${itemId}/gallery`, { headers: { cookie } }));
    expect((await second.json() as { images: unknown[] }).images).toHaveLength(2);
    expect(provider.galleryRequests).toBe(1);
  });
});
