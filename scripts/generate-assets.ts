import { mkdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import sharp from "sharp";

const root = resolve(import.meta.dirname, "..");
const publicDir = resolve(root, "apps/web/public");
const iconDir = resolve(publicDir, "icons");
const splashDir = resolve(publicDir, "splash");
await Promise.all([mkdir(iconDir, { recursive: true }), mkdir(splashDir, { recursive: true })]);

const master = await readFile(resolve(root, "assets/icon-master.svg"));
for (const size of [180, 192, 512, 1024]) {
  await sharp(master).resize(size, size).png({ compressionLevel: 9 }).toFile(resolve(iconDir, `vintbot-${size}.png`));
}

const maskableSvg = master.toString().replace('<rect width="1024" height="1024" rx="224"', '<rect width="1024" height="1024" rx="0"');
await sharp(Buffer.from(maskableSvg)).resize(512, 512).png().toFile(resolve(iconDir, "vintbot-maskable-512.png"));

const sizes = [
  [1206, 2622, "iphone-17"], [1260, 2736, "iphone-air"], [1320, 2868, "iphone-17-pro-max"],
  [1179, 2556, "iphone-recent"], [1290, 2796, "iphone-large"]
] as const;

for (const [width, height, name] of sizes) {
  for (const theme of ["light", "dark"] as const) {
    const background = theme === "dark" ? "#000000" : "#F3FBF8";
    const foreground = theme === "dark" ? "#EAFEF9" : "#102039";
    const subtitle = theme === "dark" ? "#9CB8B0" : "#4E6B64";
    const logoSize = Math.round(width * 0.25);
    const logo = await sharp(master).resize(logoSize, logoSize).png().toBuffer();
    const text = Buffer.from(`<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
      <text x="50%" y="${Math.round(height * 0.61)}" text-anchor="middle" fill="${foreground}" font-family="-apple-system,BlinkMacSystemFont,Arial" font-size="${Math.round(width * 0.072)}" font-weight="750">VintBot</text>
      <text x="50%" y="${Math.round(height * 0.655)}" text-anchor="middle" fill="${subtitle}" font-family="-apple-system,BlinkMacSystemFont,Arial" font-size="${Math.round(width * 0.032)}">Votre veille personnelle</text>
    </svg>`);
    await sharp({ create: { width, height, channels: 4, background } })
      .composite([
        { input: logo, left: Math.round((width - logoSize) / 2), top: Math.round(height * 0.32) },
        { input: text, left: 0, top: 0 }
      ])
      .png({ compressionLevel: 9 })
      .toFile(resolve(splashDir, `vintbot-${name}-${theme}.png`));
  }
}

console.log("Icônes et splash screens générés dans apps/web/public");
