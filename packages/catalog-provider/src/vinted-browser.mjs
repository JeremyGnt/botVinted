import { createInterface } from "node:readline";
import { chromium } from "playwright-extra";
import StealthPlugin from "puppeteer-extra-plugin-stealth";

const VINTED_ORIGIN = "https://www.vinted.fr";
const ALLOWED_CATALOG_PATHS = new Set([
  "/catalog", "/catalog/1904-women", "/catalog/5-men", "/catalog/1193-kids", "/catalog/1918-home"
]);
chromium.use(StealthPlugin());

let browserPromise;
let contextPromise;
let closing = false;

async function browser() {
  if (closing) throw new Error("Le navigateur est en cours d’arrêt");
  if (!browserPromise) {
    browserPromise = chromium.launch({ headless: process.env.VINTED_HELPER_HEADLESS !== "false" })
      .catch((error) => {
        browserPromise = undefined;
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
      extraHTTPHeaders: { "Accept-Language": "fr-FR,fr;q=0.9,en;q=0.7" }
    })).catch((error) => {
      contextPromise = undefined;
      throw error;
    });
  }
  return contextPromise;
}

async function collect(payload) {
  const url = new URL(payload.url);
  if (url.origin !== VINTED_ORIGIN || !ALLOWED_CATALOG_PATHS.has(url.pathname)) {
    throw new Error("Navigation refusée hors du catalogue Vinted autorisé");
  }
  const navigationTimeoutMs = Math.max(5_000, Number(payload.navigationTimeoutMs) || 25_000);
  const maxItems = Math.min(100, Math.max(1, Number(payload.maxItems) || 100));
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

    await page.waitForSelector('a[href*="/items/"]', {
      timeout: Math.min(12_000, navigationTimeoutMs)
    }).catch(() => undefined);
    // Vinted resolves image URLs lazily. Waiting for a real CDN source avoids
    // persisting cards while their images are still only placeholders.
    await page.waitForFunction(() => [...document.querySelectorAll('a[href*="/items/"] img')].some((image) => {
      const values = [image.currentSrc, image.getAttribute("src"), image.getAttribute("data-src"), image.getAttribute("srcset"), image.getAttribute("data-srcset")];
      return values.some((value) => value && /https?:\/\/(?:[^/]+\.)?vinted\.net\//i.test(value) && !value.startsWith("data:"));
    }), { timeout: Math.min(8_000, navigationTimeoutMs) }).catch(() => undefined);
    const challengeText = `${await page.title()} ${await page.locator("body").innerText({ timeout: 2_000 }).catch(() => "")}`;
    if (/captcha|vérifions que vous êtes humain|verify you are human|access denied/i.test(challengeText)) {
      throw new Error("Vinted demande une vérification humaine ; aucun contournement CAPTCHA n’est exécuté");
    }

    const cards = await page.locator('a[href*="/items/"]').evaluateAll((anchors, limit) => {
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
      const imageUrlFrom = (element) => {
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
          const url = candidates.map(validImageUrl).find(Boolean);
          if (url) return { url, alt: image.getAttribute("alt") || undefined };
        }
        const styled = [...element.querySelectorAll("[style]")].map((node) => node.getAttribute("style")?.match(/url\(["']?([^"')]+)["']?\)/i)?.[1]);
        const url = styled.map(validImageUrl).find(Boolean);
        if (url) return { url };
        return undefined;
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
        const image = imageUrlFrom(node) ?? imageUrlFrom(root);
        const subtitle = read('[data-testid$="--description-subtitle"]');
        const [size, condition] = subtitle.split("·").map((part) => part.trim());
        result.push({
          href,
          text: root.textContent?.trim() ?? "",
          title: read('[data-testid$="--title-text"], [data-testid$="--description-title"], [data-testid*="title"]'),
          brand: read('[data-testid$="--brand-text"], [data-testid*="brand"], [data-testid$="--description-title"]') || undefined,
          size: read('[data-testid$="--size-text"], [data-testid*="size"]') || size || undefined,
          condition: condition || undefined,
          imageUrl: image?.url,
          imageAlt: image?.alt,
          priceText: read('[data-testid$="--price-text"], [data-testid*="price"]') || root.textContent?.trim() || ""
        });
        if (result.length >= limit) break;
      }
      return result;
    }, maxItems);
    return { cards };
  } finally {
    await page.close().catch(() => undefined);
  }
}

async function close() {
  closing = true;
  const activeContext = await contextPromise?.catch(() => null);
  await activeContext?.close().catch(() => undefined);
  const activeBrowser = await browserPromise?.catch(() => null);
  await activeBrowser?.close().catch(() => undefined);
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
    if (command.type === "health") result = { connected: (await browser()).isConnected() };
    else if (command.type === "collect") result = await collect(command.payload ?? {});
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
