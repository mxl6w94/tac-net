import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    projects: [
      { test: { name: "rules", include: ["src/**/*.test.ts"] } },
      {
        test: {
          name: "room",
          // Each file starts its own browser, and GitHub's computer is small.
          maxWorkers: process.env.CI ? 2 : 4,
          include: ["e2e/**/*.test.ts"],
          testTimeout: 60_000,
          hookTimeout: 60_000,
        },
      },
    ],
  },
});
