import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      strategies: "injectManifest",
      srcDir: "src",
      filename: "sw.ts",
      registerType: "prompt",
      injectRegister: false,
      includeAssets: ["icons/*.png", "splash/*.png", "mock/*.svg"],
      manifest: {
        id: "/",
        name: "PGA Guardian",
        short_name: "Guardian",
        description: "Votre agent personnel de veille d’annonces.",
        lang: "fr-FR",
        dir: "ltr",
        start_url: "/?source=pwa",
        scope: "/",
        display: "fullscreen",
        display_override: ["fullscreen", "standalone"],
        orientation: "portrait-primary",
        background_color: "#08111F",
        theme_color: "#08111F",
        categories: ["shopping", "utilities"],
        icons: [
          { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
          { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
          { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" }
        ],
        shortcuts: [
          { name: "Nouvelles annonces", short_name: "Feed", url: "/?tab=feed", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
          { name: "Mes recherches", short_name: "Recherches", url: "/?tab=searches", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
          { name: "Nouvelle recherche", short_name: "Ajouter", url: "/?tab=searches&create=1", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] }
        ]
      },
      injectManifest: {
        globPatterns: ["**/*.{js,css,html,png,svg,woff2}"],
        maximumFileSizeToCacheInBytes: 4_500_000
      },
      devOptions: { enabled: false, type: "module" }
    })
  ],
  server: {
    port: 5173,
    proxy: {
      "/api": process.env.PGA_API_PROXY_TARGET ?? "http://localhost:3000",
      "/health": process.env.PGA_API_PROXY_TARGET ?? "http://localhost:3000"
    }
  },
  build: {
    target: "safari16.4",
    sourcemap: true,
    cssCodeSplit: true
  }
});
