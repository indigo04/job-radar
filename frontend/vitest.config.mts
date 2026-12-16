import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Measure every application module, even when no test imports it.
    coverage: {
      provider: "v8",
      include: ["src/**/*.{ts,tsx}"],
      exclude: ["**/*.spec.ts"],
      reporter: ["text-summary", "json", "html"],
      thresholds: {
        lines: 100,
        statements: 100,
        functions: 100,
        branches: 100,
      },
    },
    include: ["test/**/*.spec.tsx"],
  },
});
