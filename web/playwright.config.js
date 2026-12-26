import { defineConfig } from "@playwright/test";

const PORT = 4179;

export default defineConfig({
  testDir: "./tests",
  outputDir: "./tests/results",
  fullyParallel: true,
  workers: 4,
  reporter: "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
  },
  projects: [
    { name: "chrome", use: { browserName: "chromium", channel: "chromium" } },
    { name: "safari", use: { browserName: "webkit" }, grep: /@safari/ },
  ],
  // "test" mode is the production build plus window.__mapCamera (see MapView).
  webServer: {
    command:
      `vite build --mode test --outDir tests/build --emptyOutDir && ` +
      `vite preview --outDir tests/build --port ${PORT} --strictPort`,
    port: PORT,
  },
});
