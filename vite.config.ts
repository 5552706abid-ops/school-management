import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Client root stays client/ exactly like the original project layout;
// the build output (dist/) is what Vercel serves, with api/actions.ts
// deployed as a serverless function.
export default defineConfig({
  root: "client",
  plugins: [react(), tailwindcss()],
  build: {
    outDir: "../dist",
    emptyOutDir: true,
    chunkSizeWarningLimit: 4096,
  },
  server: {
    proxy: {
      "/api": "http://localhost:3000",
    },
  },
});
