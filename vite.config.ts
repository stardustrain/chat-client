import { defineConfig } from "vite-plus";

export default defineConfig({
  defaultPackage: "./apps/web",
  fmt: {
    // routeTree.gen.ts is generated on every dev/build and its output is
    // not formatter-stable, so it stays out of fmt and lint.
    ignorePatterns: [
      ".opencode/**",
      "apps/web/dist/**",
      "apps/web/src/routeTree.gen.ts",
      "test-results/**",
      "playwright-report/**",
    ],
  },
  lint: {
    ignorePatterns: [
      ".opencode/**",
      "apps/web/dist/**",
      "apps/web/src/routeTree.gen.ts",
      "test-results/**",
      "playwright-report/**",
    ],
    plugins: ["typescript", "oxc"],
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
    overrides: [
      {
        files: ["apps/web/**"],
        plugins: ["react"],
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
      },
    ],
  },
  test: {
    include: ["apps/web/src/**/*.test.{ts,tsx}"],
    environment: "node",
  },
});
