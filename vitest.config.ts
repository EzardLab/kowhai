import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: [
      "packages/*/src/**/*.test.ts",
      "tools/*/src/**/*.test.{ts,js}",
      "apps/*/src/**/*.test.{ts,tsx}",
      "apps/*/verify/**/*.test.mjs",
    ],
  },
});
