import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.pw.ts",
  use: {
    baseURL: "http://127.0.0.1:4173" + (process.env.VITE_BASE || "/"),
    channel: "chrome",
    viewport: { width: 390, height: 844 },
    hasTouch: true,
  },
  webServer: {
    command:
      "node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 4173 --strictPort",
    url: "http://127.0.0.1:4173" + (process.env.VITE_BASE || "/"),
  },
});
