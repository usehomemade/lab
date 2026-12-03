import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  // three.js is one large module; the warning is expected.
  build: { chunkSizeWarningLimit: 1600 },
  server: { host: true, port: 5173, proxy: { "/api": "http://localhost:3000" } },
});
