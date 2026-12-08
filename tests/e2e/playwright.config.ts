import { defineConfig } from "@playwright/test";

const chromium = { name: "chromium", use: { browserName: "chromium" } } as const;
const projects = process.env.MOVIO_BROWSER_MATRIX === "1"
  ? [
      chromium,
      { name: "firefox", use: { browserName: "firefox" } },
      { name: "webkit", use: { browserName: "webkit" } },
    ] as const
  : [chromium];

export default defineConfig({
  testDir: "./specs",
  projects: [...projects],
  use: {
    baseURL: process.env.MOVIO_BASE_URL ?? "http://127.0.0.1:8000",
  },
});
