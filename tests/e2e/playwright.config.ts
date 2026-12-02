import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./specs",
  use: {
    baseURL: process.env.MOVIO_BASE_URL ?? "http://127.0.0.1:8000",
    browserName: "chromium",
  },
});
