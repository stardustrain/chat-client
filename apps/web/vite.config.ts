import { fileURLToPath } from "node:url";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, lazyPlugins } from "vite-plus";

const chatServerUrl = process.env.CHAT_SERVER_URL ?? "http://127.0.0.1:8080";
const edsUrl = process.env.EDS_URL ?? "ws://127.0.0.1:8081";

export default defineConfig({
  plugins: lazyPlugins(() => [
    tanstackRouter({ target: "react", autoCodeSplitting: true }),
    tailwindcss(),
    react(),
  ]),
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  server: {
    proxy: {
      // The chat server only accepts POST /signup; GET /signup is the SPA
      // route, so document navigations must bypass the proxy.
      "/signup": {
        target: chatServerUrl,
        changeOrigin: true,
        bypass(req) {
          if (req.method !== "POST") {
            return req.url;
          }
        },
      },
      "/me": { target: chatServerUrl, changeOrigin: true },
      "/ws": { target: edsUrl, ws: true, changeOrigin: false },
    },
  },
  test: {
    include: ["src/**/*.test.{ts,tsx}"],
    environment: "node",
  },
});
