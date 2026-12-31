import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    projects: [
      { test: { name: "rules", include: ["src/**/*.test.ts"] } },
      {
        test: {
          name: "room",
          // Each file starts its own browser.
          maxWorkers: 4,
          include: ["e2e/**/*.test.ts"],
          testTimeout: 30_000,
          hookTimeout: 60_000,
        },
      },
    ],
  },
});
