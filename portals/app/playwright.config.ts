import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./test-support/browser", testMatch: "*.spec.ts", workers: 1, fullyParallel: false,
  timeout: 300_000, globalTimeout: 900_000, expect: { timeout: 45_000 },
  reporter: [["list"], ["json", { outputFile: "test-results/q3/playwright.json" }]],
  outputDir: "test-results/q3/browser", use: { browserName: "chromium", ...(process.env.Q3_BROWSER_CHANNEL ? { channel: process.env.Q3_BROWSER_CHANNEL } : {}), viewport: { width: 1655, height: 881 }, trace: "retain-on-failure", screenshot: "only-on-failure" },
});
