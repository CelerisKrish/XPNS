import { fileURLToPath, URL } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";
// In development /api goes to the Node backend, so the session cookie stays first-party.
const api = process.env.XPNS_API_URL ?? "http://localhost:4000";
export default defineConfig({
    plugins: [react(), tailwindcss()],
    resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
    server: { port: 5173, proxy: { "/api": { target: api, changeOrigin: false } } },
    preview: { port: 4173, proxy: { "/api": { target: api, changeOrigin: false } } },
    build: { sourcemap: false },
    test: { environment: "node", include: ["src/**/*.test.js"] },
});
