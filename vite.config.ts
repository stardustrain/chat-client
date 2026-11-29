import { fileURLToPath } from "node:url";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, lazyPlugins } from "vite-plus";

const chatServerUrl = process.env.CHAT_SERVER_URL ?? "http://127.0.0.1:8080";
const edsUrl = process.env.EDS_URL ?? "ws://127.0.0.1:8081";

export default defineConfig({
  fmt: {
    ignorePatterns: [".opencode/**", "dist/**", "test-results/**", "playwright-report/**"],
  },
  lint: {
    ignorePatterns: [".opencode/**", "dist/**", "test-results/**", "playwright-report/**"],
    plugins: ["react", "typescript", "oxc"],
    rules: {
      "react/rules-of-hooks": "error",
      "react/only-export-components": [
        "warn",
        {
          allowConstantExport: true,
        },
      ],
      "vite-plus/prefer-vite-plus-imports": "error",
    },
    options: {
      typeAware: true,
      typeCheck: true,
    },
    jsPlugins: [
      {
        name: "vite-plus",
        specifier: "vite-plus/oxlint-plugin",
      },
    ],
  },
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
      "/ws": { target: edsUrl, ws: true, changeOrigin: true },
    },
  },
  test: {
    include: ["src/**/*.test.{ts,tsx}"],
    environment: "node",
  },
});
