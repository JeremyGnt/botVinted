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
  await sharp(master).resize(size, size).png({ compressionLevel: 9 }).toFile(resolve(iconDir, `vintbot-solid-${size}.png`));
}

await sharp(master).resize(512, 512).png().toFile(resolve(iconDir, "vintbot-solid-maskable-512.png"));

const sizes = [
  [1206, 2622, "iphone-17"], [1260, 2736, "iphone-air"], [1320, 2868, "iphone-17-pro-max"],
  [1179, 2556, "iphone-recent"], [1290, 2796, "iphone-large"]
] as const;

for (const [width, height, name] of sizes) {
  for (const theme of ["light", "dark"] as const) {
    const background = theme === "dark" ? "#000000" : "#ffffff";
    await sharp({ create: { width, height, channels: 4, background } })
      .png({ compressionLevel: 9 })
      .toFile(resolve(splashDir, `vintbot-plain-${name}-${theme}.png`));
  }
}

console.log("Icônes et splash screens générés dans apps/web/public");
