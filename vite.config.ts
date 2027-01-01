import { fileURLToPath, URL } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import sitemap from "vite-plugin-sitemap";

const staticRoutes: string[] = [
  "/",
  "/docs",
  "/components",
  "/promptlab",
  "/pricing",
  "/privacy",
  "/terms",
  "/cookies",
  "/security",
  "/contact",
];
const dynamicRoutes: string[] = [];

export default defineConfig({
  plugins: [
    react(),
    sitemap({
      hostname: "https://getsolokit.dev",
      dynamicRoutes: [...staticRoutes, ...dynamicRoutes],
      generateRobotsTxt: false,
    }),
  ],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
});
