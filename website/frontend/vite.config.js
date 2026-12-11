import { fileURLToPath, URL } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";
// In development /api goes to the Node backend, so the session cookie stays first-party.
const api = process.env.XPNS_API_URL ?? "http://localhost:4000";
const apiProxy = {
    target: api,
    changeOrigin: false,
    // When the backend restarts, close the browser's side too, so live sync reconnects at once
    // instead of waiting on a connection that only looks open.
    configure: (proxy) => {
        proxy.on("error", (_err, _req, res) => {
            if ("destroy" in res)
                res.destroy();
        });
        proxy.on("proxyRes", (proxyRes, _req, res) => {
            // Only a response cut off midway (the backend went away), never a finished one.
            proxyRes.on("close", () => {
                if (!proxyRes.complete)
                    res.destroy();
            });
        });
    },
};
export default defineConfig({
    plugins: [react(), tailwindcss()],
    resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
    server: { port: 5173, proxy: { "/api": apiProxy } },
    preview: { port: 4173, proxy: { "/api": apiProxy } },
    build: { sourcemap: false },
    test: { environment: "node", include: ["src/**/*.test.js"] },
});
