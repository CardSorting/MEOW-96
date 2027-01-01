// [LAYER: UI]
import path from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          const normalized = id.replaceAll("\\", "/");
          if (normalized.includes("/node_modules/")) {
            if (normalized.includes("/react-router")) return "vendor-router";
            if (normalized.includes("/lucide-react/")) return undefined;
            if (
              normalized.includes("/react-dom/") ||
              normalized.includes("/react/") ||
              normalized.includes("/scheduler/")
            ) {
              return "vendor-react";
            }
            return "vendor";
          }
          if (
            normalized.endsWith("/src/i18n/packs/en.ts") ||
            normalized.endsWith("/src/i18n/registry.ts")
          ) {
            return "i18n-en";
          }
        },
      },
    },
  },
  server: {
    port: 5173,
    proxy: {
      "/api/v1": {
        target: process.env.VITE_MEOW96_API_URL || "http://127.0.0.1:8080",
        changeOrigin: true,
      },
      "/v1": {
        target: process.env.VITE_MEOW96_API_URL || "http://127.0.0.1:8080",
        changeOrigin: true,
      },
      "/metrics": {
        target: process.env.VITE_MEOW96_API_URL || "http://127.0.0.1:8080",
        changeOrigin: true,
      },
      "/healthz": {
        target: process.env.VITE_MEOW96_API_URL || "http://127.0.0.1:8080",
        changeOrigin: true,
      },
      "/readyz": {
        target: process.env.VITE_MEOW96_API_URL || "http://127.0.0.1:8080",
        changeOrigin: true,
      },
    },
  },
});
