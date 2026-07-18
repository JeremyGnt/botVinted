import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import sharp from "sharp";

const root = resolve(import.meta.dirname, "..");
const publicDir = resolve(root, "apps/web/public");
const iconDir = resolve(publicDir, "icons");
const splashDir = resolve(publicDir, "splash");
const mockDir = resolve(publicDir, "mock");
await Promise.all([mkdir(iconDir, { recursive: true }), mkdir(splashDir, { recursive: true }), mkdir(mockDir, { recursive: true })]);

const master = await readFile(resolve(root, "assets/icon-master.svg"));
for (const size of [180, 192, 512, 1024]) {
  await sharp(master).resize(size, size).png({ compressionLevel: 9 }).toFile(resolve(iconDir, `icon-${size}.png`));
}

const maskableSvg = master.toString().replace('<rect width="1024" height="1024" rx="224"', '<rect width="1024" height="1024" rx="0"');
await sharp(Buffer.from(maskableSvg)).resize(512, 512).png().toFile(resolve(iconDir, "icon-maskable-512.png"));

const sizes = [
  [1206, 2622, "iphone-17"], [1260, 2736, "iphone-air"], [1320, 2868, "iphone-17-pro-max"],
  [1179, 2556, "iphone-recent"], [1290, 2796, "iphone-large"]
] as const;

for (const [width, height, name] of sizes) {
  for (const theme of ["light", "dark"] as const) {
    const background = theme === "dark" ? "#08111F" : "#F3FBF8";
    const foreground = theme === "dark" ? "#EAFEF9" : "#102039";
    const subtitle = theme === "dark" ? "#9CB8B0" : "#4E6B64";
    const logoSize = Math.round(width * 0.25);
    const logo = await sharp(master).resize(logoSize, logoSize).png().toBuffer();
    const text = Buffer.from(`<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
      <text x="50%" y="${Math.round(height * 0.61)}" text-anchor="middle" fill="${foreground}" font-family="-apple-system,BlinkMacSystemFont,Arial" font-size="${Math.round(width * 0.072)}" font-weight="750">PGA Guardian</text>
      <text x="50%" y="${Math.round(height * 0.655)}" text-anchor="middle" fill="${subtitle}" font-family="-apple-system,BlinkMacSystemFont,Arial" font-size="${Math.round(width * 0.032)}">Votre veille personnelle</text>
    </svg>`);
    await sharp({ create: { width, height, channels: 4, background } })
      .composite([
        { input: logo, left: Math.round((width - logoSize) / 2), top: Math.round(height * 0.32) },
        { input: text, left: 0, top: 0 }
      ])
      .png({ compressionLevel: 9 })
      .toFile(resolve(splashDir, `${name}-${theme}.png`));
  }
}

const mockAssets = [
  ["jacket", "#416B86", "#D3E9F0", "Veste"], ["sneakers", "#AAA9A3", "#F4F0E7", "Sneakers"],
  ["shirt", "#A27B55", "#E8D3B5", "Surchemise"], ["fleece", "#303840", "#83D8C5", "Polaire"],
  ["trail", "#B9A47F", "#F0E0C2", "Trail"], ["sweater", "#5A785E", "#D5E4D1", "Mérinos"],
  ["harrington", "#2D526D", "#CFDFE9", "Harrington"], ["denim", "#355D87", "#ACC8E0", "Denim"]
] as const;
for (const [name, dark, light, label] of mockAssets) {
  for (const detail of [false, true]) {
    const fileName = `${name}${detail ? "-detail" : ""}.svg`;
    const motif = detail
      ? `<path d="M180 0h240L600 1100H0Z" fill="${light}" opacity=".28"/><circle cx="670" cy="290" r="210" fill="none" stroke="${light}" stroke-width="44" opacity=".4"/>`
      : `<circle cx="720" cy="190" r="320" fill="${light}" opacity=".22"/><path d="M0 930 900 560v540H0Z" fill="${light}" opacity=".16"/>`;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="1100" viewBox="0 0 900 1100"><defs><linearGradient id="g" x1="0" x2="1" y2="1"><stop stop-color="${dark}"/><stop offset="1" stop-color="#142333"/></linearGradient></defs><rect width="900" height="1100" fill="url(#g)"/>${motif}<path d="M310 350c35-78 92-118 140-118s105 40 140 118l85 72-82 103-42-47v350H349V478l-42 47-82-103Z" fill="${light}" opacity=".9"/><path d="M390 245c4 75 116 75 120 0" fill="none" stroke="${dark}" stroke-width="18" opacity=".65"/><text x="54" y="1020" font-family="-apple-system,BlinkMacSystemFont,Arial" fill="white" font-size="52" font-weight="700">${label}</text><text x="56" y="1066" font-family="-apple-system,BlinkMacSystemFont,Arial" fill="white" opacity=".62" font-size="24">Provider de démonstration</text></svg>`;
    await writeFile(resolve(mockDir, fileName), svg);
  }
}

console.log("Icônes et splash screens générés dans apps/web/public");
