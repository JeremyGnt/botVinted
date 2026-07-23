import { createInterface } from "node:readline";
import { chromium } from "playwright-extra";
import StealthPlugin from "puppeteer-extra-plugin-stealth";

const VINTED_ORIGIN = "https://www.vinted.fr";
const ALLOWED_CATALOG_PATHS = new Set([
  "/catalog", "/catalog/1904-women", "/catalog/5-men", "/catalog/1193-kids", "/catalog/1918-home"
]);
const CATALOG_ITEM_LINK_SELECTOR = '[data-testid="grid-item"] a[href*="/items/"], main a[href*="/items/"]';
chromium.use(StealthPlugin());

let browserPromise;
let contextPromise;
let apiPagePromise;
let resetPromise;
let browserStartedAt = 0;
let navigationCount = 0;
let closing = false;

const maxSessionNavigations = Math.max(5, Number(process.env.VINTED_MAX_SESSION_NAVIGATIONS) || 30);
const maxSessionAgeMs = Math.max(5 * 60_000, (Number(process.env.VINTED_MAX_SESSION_MINUTES) || 20) * 60_000);

async function browser() {
  if (closing) throw new Error("Le navigateur est en cours d’arrêt");
  if (!browserPromise) {
    browserPromise = chromium.launch({
      headless: process.env.VINTED_HELPER_HEADLESS !== "false",
      // Railway/Docker commonly exposes a very small /dev/shm. Chromium renderers
      // otherwise accumulate there until every subsequent page.goto crashes.
      args: ["--disable-dev-shm-usage"]
    }).then((instance) => {
      browserStartedAt = Date.now();
      return instance;
    })
      .catch((error) => {
        browserPromise = undefined;
        browserStartedAt = 0;
        throw error;
      });
  }
  return browserPromise;
}

async function context() {
  if (!contextPromise) {
    contextPromise = browser().then((instance) => instance.newContext({
      locale: "fr-FR",
      timezoneId: "Europe/Paris",
      viewport: { width: 1440, height: 1000 },
      serviceWorkers: "block",
      extraHTTPHeaders: { "Accept-Language": "fr-FR,fr;q=0.9,en;q=0.7" }
    })).catch((error) => {
      contextPromise = undefined;
      throw error;
    });
  }
  return contextPromise;
}

async function resetBrowserSession() {
  if (resetPromise) return resetPromise;
  const staleApiPage = apiPagePromise;
  const staleContext = contextPromise;
  const staleBrowser = browserPromise;
  apiPagePromise = undefined;
  contextPromise = undefined;
  browserPromise = undefined;
  browserStartedAt = 0;
  navigationCount = 0;
  resetPromise = (async () => {
    const activeApiPage = await staleApiPage?.catch(() => null);
    await activeApiPage?.close().catch(() => undefined);
    const activeContext = await staleContext?.catch(() => null);
    await activeContext?.close().catch(() => undefined);
    const activeBrowser = await staleBrowser?.catch(() => null);
    await activeBrowser?.close().catch(() => undefined);
  })().finally(() => {
    resetPromise = undefined;
  });
  return resetPromise;
}

async function prepareNavigation() {
  const expired = browserStartedAt > 0 && Date.now() - browserStartedAt >= maxSessionAgeMs;
  if (navigationCount >= maxSessionNavigations || expired) await resetBrowserSession();
  navigationCount += 1;
}

function recoverableBrowserError(error) {
  const message = error instanceof Error ? error.message : String(error);
  return /page crashed|target (?:page|context|browser).*closed|browser.*(?:closed|disconnected)|has been closed|navigation.*timeout|page\.goto: timeout/i.test(message);
}

async function withBrowserRecovery(task) {
  try {
    return await task();
  } catch (error) {
    if (!recoverableBrowserError(error) || closing) throw error;
    await resetBrowserSession();
    try {
      return await task();
    } catch (retryError) {
      await resetBrowserSession();
      throw retryError;
    }
  }
}

async function health() {
  return withBrowserRecovery(async () => {
    const instance = await browser();
    if (!instance.isConnected()) throw new Error("Browser disconnected");
    const page = await (await context()).newPage();
    try {
      const responsive = await page.evaluate(() => true);
      return { connected: responsive && instance.isConnected() };
    } finally {
      await page.close().catch(() => undefined);
    }
  });
}

async function apiPage(navigationTimeoutMs = 25_000) {
  if (!apiPagePromise) {
    apiPagePromise = (async () => {
      await prepareNavigation();
      const page = await (await context()).newPage();
      const response = await page.goto(`${VINTED_ORIGIN}/catalog?search_text=`, {
        waitUntil: "domcontentloaded",
        timeout: navigationTimeoutMs
      });
      if (!response || response.status() >= 400) {
        await page.close().catch(() => undefined);
        throw new Error(`Vinted a répondu avec le statut HTTP ${response?.status() ?? "inconnu"}`);
      }
      const challengeText = `${await page.title()} ${await page.locator("body").innerText({ timeout: 2_000 }).catch(() => "")}`;
      if (/captcha|vérifions que vous êtes humain|verify you are human|access denied/i.test(challengeText)) {
        await page.close().catch(() => undefined);
        throw new Error("Vinted demande une vérification humaine ; aucun contournement CAPTCHA n’est exécuté");
      }
      return page;
    })().catch((error) => {
      apiPagePromise = undefined;
      throw error;
    });
  }
  return apiPagePromise;
}

async function apiGet(path, navigationTimeoutMs = 25_000) {
  const allowed = path === "/api/v2/size_groups" || path === "/api/v2/colors" || path.startsWith("/api/v2/brands?keyword=");
  if (!allowed) throw new Error("Endpoint Vinted non autorisé");
  const page = await apiPage(navigationTimeoutMs);
  return page.evaluate(async (apiPath) => {
    const response = await fetch(apiPath, {
      credentials: "include",
      headers: { Accept: "application/json, text/plain, */*", "X-Requested-With": "XMLHttpRequest" }
    });
    if (!response.ok) throw new Error(`Vinted API a répondu avec le statut HTTP ${response.status}`);
    return response.json();
  }, path);
}

async function catalogTree(navigationTimeoutMs = 25_000) {
  const page = await apiPage(navigationTimeoutMs);
  return page.evaluate(() => {
    const balancedObject = (source, start) => {
      let depth = 0;
      let quoted = false;
      let escaped = false;
      for (let index = start; index < source.length; index += 1) {
        const character = source[index];
        if (quoted) {
          if (escaped) escaped = false;
          else if (character === "\\") escaped = true;
          else if (character === '"') quoted = false;
          continue;
        }
        if (character === '"') quoted = true;
        else if (character === "{") depth += 1;
        else if (character === "}" && --depth === 0) return source.slice(start, index + 1);
      }
      return null;
    };
    for (const script of document.scripts) {
      const source = script.textContent ?? "";
      const callStart = source.indexOf("self.__next_f.push(");
      if (callStart < 0) continue;
      try {
        const frame = JSON.parse(source.slice(callStart + "self.__next_f.push(".length, source.lastIndexOf(")")));
        const payload = typeof frame?.[1] === "string" ? frame[1] : "";
        const marker = payload.indexOf('{"catalogTree":');
        if (marker < 0) continue;
        const serialized = balancedObject(payload, marker);
        if (!serialized) continue;
        const parsed = JSON.parse(serialized);
        if (Array.isArray(parsed.catalogTree)) return parsed.catalogTree;
      } catch {
        // Other React Server Component frames are not category data.
      }
    }
    throw new Error("Arborescence des catégories Vinted introuvable dans la page catalogue");
  });
}

async function filters(payload) {
  const navigationTimeoutMs = Math.max(5_000, Number(payload.navigationTimeoutMs) || 25_000);
  const [catalogs, sizeGroups, colors] = await Promise.all([
    catalogTree(navigationTimeoutMs).catch((error) => { throw new Error(`catalogue : ${error.message}`); }),
    apiGet("/api/v2/size_groups", navigationTimeoutMs).catch((error) => { throw new Error(`size_groups : ${error.message}`); }),
    apiGet("/api/v2/colors", navigationTimeoutMs).catch((error) => { throw new Error(`colors : ${error.message}`); })
  ]);
  return { catalogs, sizeGroups, colors };
}

async function brands(payload) {
  const keyword = String(payload.keyword ?? "").trim();
  if (keyword.length > 80) return { brands: [] };
  const navigationTimeoutMs = Math.max(5_000, Number(payload.navigationTimeoutMs) || 25_000);
  return apiGet(`/api/v2/brands?keyword=${encodeURIComponent(keyword)}`, navigationTimeoutMs);
}

async function collectOnce(payload) {
  const url = new URL(payload.url);
  if (url.origin !== VINTED_ORIGIN || !ALLOWED_CATALOG_PATHS.has(url.pathname)) {
    throw new Error("Navigation refusée hors du catalogue Vinted autorisé");
  }
  const navigationTimeoutMs = Math.max(5_000, Number(payload.navigationTimeoutMs) || 25_000);
  const maxItems = Math.min(100, Math.max(1, Number(payload.maxItems) || 100));
  await prepareNavigation();
  const page = await (await context()).newPage();
  try {
    await page.route("**/*", async (route) => {
      const type = route.request().resourceType();
      if (type === "font" || type === "media") await route.abort();
      else await route.continue();
    });
    const response = await page.goto(url.toString(), {
      waitUntil: "domcontentloaded",
      timeout: navigationTimeoutMs
    });
    if (!response || response.status() >= 400) {
      throw new Error(`Vinted a répondu avec le statut HTTP ${response?.status() ?? "inconnu"}`);
    }

    const consent = page.getByRole("button", { name: /tout accepter|accepter tout|accept all/i }).first();
    if (await consent.isVisible().catch(() => false)) {
      await consent.click({ timeout: 2_000 }).catch(() => undefined);
    }

    await page.waitForSelector(CATALOG_ITEM_LINK_SELECTOR, {
      timeout: Math.min(12_000, navigationTimeoutMs)
    }).catch(() => undefined);
    // Vinted resolves image URLs lazily. Waiting for a real CDN source avoids
    // persisting cards while their images are still only placeholders.
    await page.waitForFunction((selector) => [...document.querySelectorAll(selector)].some((anchor) =>
      [...anchor.querySelectorAll("img")].some((image) => {
        const values = [image.currentSrc, image.getAttribute("src"), image.getAttribute("data-src"), image.getAttribute("srcset"), image.getAttribute("data-srcset")];
        return values.some((value) => value && /https?:\/\/(?:[^/]+\.)?vinted\.net\//i.test(value) && !value.startsWith("data:"));
      })
    ), CATALOG_ITEM_LINK_SELECTOR, { timeout: Math.min(8_000, navigationTimeoutMs) }).catch(() => undefined);
    const challengeText = `${await page.title()} ${await page.locator("body").innerText({ timeout: 2_000 }).catch(() => "")}`;
    if (/captcha|vérifions que vous êtes humain|verify you are human|access denied/i.test(challengeText)) {
      throw new Error("Vinted demande une vérification humaine ; aucun contournement CAPTCHA n’est exécuté");
    }

    const cards = await page.locator(CATALOG_ITEM_LINK_SELECTOR).evaluateAll((anchors, limit) => {
      const seen = new Set();
      const result = [];
      const largestFromSrcSet = (value) => value?.split(",").map((candidate) => candidate.trim().split(/\s+/)[0]).filter(Boolean).at(-1);
      const validImageUrl = (value) => {
        if (!value || value.startsWith("data:") || value.endsWith(".svg")) return undefined;
        try {
          const parsed = new URL(value, location.origin);
          return /^https?:$/.test(parsed.protocol) && /(?:^|\.)vinted\.net$/i.test(parsed.hostname) ? parsed.href : undefined;
        } catch {
          return undefined;
        }
      };
      const imagesFrom = (element) => {
        const found = [];
        const seenUrls = new Set();
        const add = (url, alt) => {
          if (url && !seenUrls.has(url)) {
            seenUrls.add(url);
            found.push({ url, alt: alt || undefined });
          }
        };
        const images = [...element.querySelectorAll("img")];
        for (const image of images) {
          const picture = image.closest("picture");
          const candidates = [
            ...[...picture?.querySelectorAll("source") ?? []].flatMap((source) => [
              largestFromSrcSet(source.getAttribute("data-srcset")),
              largestFromSrcSet(source.getAttribute("srcset"))
            ]),
            largestFromSrcSet(image.getAttribute("data-srcset")),
            largestFromSrcSet(image.getAttribute("srcset")),
            image.getAttribute("data-src"),
            image.getAttribute("data-lazy-src"),
            image.getAttribute("data-original"),
            image.currentSrc,
            image.getAttribute("src")
          ];
          add(candidates.map(validImageUrl).find(Boolean), image.getAttribute("alt"));
        }
        const styled = [...element.querySelectorAll("[style]")].map((node) => node.getAttribute("style")?.match(/url\(["']?([^"')]+)["']?\)/i)?.[1]);
        for (const value of styled) add(validImageUrl(value));
        return found;
      };
      for (const node of anchors) {
        if (!(node instanceof HTMLAnchorElement)) continue;
        const href = node.href;
        if (seen.has(href)) continue;
        seen.add(href);
        let root = node;
        for (let level = 0; level < 5 && root.parentElement; level += 1) {
          root = root.parentElement;
          if (root.querySelector('[data-testid$="--price-text"], [data-testid*="price"]')) break;
        }
        const read = (selector) => root.querySelector(selector)?.textContent?.trim() ?? "";
        const images = imagesFrom(node);
        if (!images.length) images.push(...imagesFrom(root));
        const subtitle = read('[data-testid$="--description-subtitle"]');
        const subtitleParts = subtitle.split("·").map((part) => part.trim()).filter(Boolean);
        const conditionPattern = /^(?:neuf avec étiquette|neuf sans étiquette|très bon état|bon état|satisfaisant)$/i;
        const condition = subtitleParts.findLast((part) => conditionPattern.test(part));
        const size = subtitleParts.filter((part) => part !== condition).join(" · ") || undefined;
        result.push({
          href,
          text: root.textContent?.trim() ?? "",
          title: read('[data-testid$="--title-text"], [data-testid$="--description-title"], [data-testid*="title"]'),
          brand: read('[data-testid$="--brand-text"], [data-testid*="brand"], [data-testid$="--description-title"]') || undefined,
          size: read('[data-testid$="--size-text"], [data-testid*="size"]') || size || undefined,
          condition: condition || undefined,
          imageUrl: images[0]?.url,
          imageAlt: images[0]?.alt,
          images,
          priceText: read('[data-testid$="--price-text"], [data-testid*="price"]') || root.textContent?.trim() || ""
        });
        if (result.length >= limit) break;
      }
      return result;
    }, maxItems);
    if (cards.length === 0 && !/aucun (?:article|résultat)|0 résultat|no (?:items|results)|nothing found/i.test(challengeText)) {
      throw new Error("Aucune carte Vinted détectée alors que la page ne signale pas une recherche vide");
    }
    return { cards };
  } finally {
    await page.close().catch(() => undefined);
  }
}

async function collect(payload) {
  return withBrowserRecovery(() => collectOnce(payload));
}

async function itemSellerOnce(payload) {
  const url = new URL(payload.url);
  if (url.origin !== VINTED_ORIGIN || !/^\/items\/\d+(?:-[^/]*)?$/.test(url.pathname)) {
    throw new Error("Navigation refusée hors d’une annonce Vinted autorisée");
  }
  const navigationTimeoutMs = Math.max(5_000, Number(payload.navigationTimeoutMs) || 25_000);
  await prepareNavigation();
  const page = await (await context()).newPage();
  try {
    await page.route("**/*", async (route) => {
      const type = route.request().resourceType();
      if (type === "font" || type === "image" || type === "media") await route.abort();
      else await route.continue();
    });
    const response = await page.goto(url.toString(), {
      waitUntil: "domcontentloaded",
      timeout: navigationTimeoutMs
    });
    if (!response || response.status() >= 400) {
      throw new Error(`Vinted a répondu avec le statut HTTP ${response?.status() ?? "inconnu"}`);
    }
    await page.getByTestId("profile-username").waitFor({
      state: "attached",
      timeout: Math.min(12_000, navigationTimeoutMs)
    }).catch(() => undefined);
    const challengeText = `${await page.title()} ${await page.locator("body").innerText({ timeout: 2_000 }).catch(() => "")}`;
    if (/captcha|vérifions que vous êtes humain|verify you are human|access denied/i.test(challengeText)) {
      throw new Error("Vinted demande une vérification humaine ; aucun contournement CAPTCHA n’est exécuté");
    }
    const details = await page.getByTestId("profile-username").evaluate((usernameNode) => {
      const sellerName = usernameNode.textContent?.trim() || undefined;
      const profileLink = usernameNode.closest("a");
      const rating = profileLink?.querySelector('[class*="Rating__rating"]');
      const ariaLabel = rating?.getAttribute("aria-label") ?? "";
      const ratingMatch = ariaLabel.match(/(\d+(?:[.,]\d+)?)\s*(?:sur|out of)\s*5/i);
      const parsedRating = ratingMatch?.[1] ? Number.parseFloat(ratingMatch[1].replace(",", ".")) : undefined;
      const reviewLabel = rating?.querySelector('[class*="Rating__label"]')?.textContent ?? "";
      const parsedReviewCount = Number.parseInt(reviewLabel.replace(/[^\d]/g, ""), 10);
      return {
        sellerName,
        sellerRating: Number.isFinite(parsedRating) && parsedRating >= 0 && parsedRating <= 5 ? parsedRating : undefined,
        sellerReviewCount: Number.isFinite(parsedReviewCount) && parsedReviewCount >= 0 ? parsedReviewCount : undefined
      };
    }).catch(() => null);
    if (!details?.sellerName) throw new Error("Le profil vendeur est introuvable sur l’annonce Vinted");
    return details;
  } finally {
    await page.close().catch(() => undefined);
  }
}

async function itemSeller(payload) {
  return withBrowserRecovery(() => itemSellerOnce(payload));
}

async function close() {
  closing = true;
  await resetBrowserSession();
}

function respond(message) {
  process.stdout.write(`${JSON.stringify(message)}\n`);
}

const lines = createInterface({ input: process.stdin });
lines.on("line", async (line) => {
  let command;
  try {
    command = JSON.parse(line);
    let result;
    if (command.type === "health") result = await health();
    else if (command.type === "collect") result = await collect(command.payload ?? {});
    else if (command.type === "item-seller") result = await itemSeller(command.payload ?? {});
    else if (command.type === "filters") result = await withBrowserRecovery(() => filters(command.payload ?? {}));
    else if (command.type === "brands") result = await withBrowserRecovery(() => brands(command.payload ?? {}));
    else if (command.type === "close") result = await close();
    else throw new Error(`Commande navigateur inconnue : ${command.type}`);
    respond({ id: command.id, ok: true, result });
    if (command.type === "close") setImmediate(() => process.exit(0));
  } catch (error) {
    respond({
      id: command?.id ?? -1,
      ok: false,
      error: error instanceof Error ? error.message : String(error)
    });
  }
});

lines.on("close", () => void close().finally(() => process.exit(0)));
process.on("SIGTERM", () => void close().finally(() => process.exit(0)));
