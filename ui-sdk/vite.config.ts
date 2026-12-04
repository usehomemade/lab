import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  // three.js is one large module; the warning is expected.
  // The manifest lets server.mjs preload the one console a page shows.
  build: { chunkSizeWarningLimit: 1600, manifest: true },
  server: { host: true, port: 5173, proxy: { "/api": "http://localhost:3000" } },
});
