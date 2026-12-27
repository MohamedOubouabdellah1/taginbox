import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./tests",
  testMatch: "**/*.e2e.ts",
  workers: 1,
  timeout: 35000,
  use: {
    baseURL: "http://127.0.0.1:3407",
    launchOptions: { executablePath: process.env.CHROME_BIN },
    locale: "en-US",
    colorScheme: "light",
  },
  webServer: [
    {
      command: "npm start -- -H 127.0.0.1 -p 3407",
      url: "http://127.0.0.1:3407",
      env: {
        TAGINBOX_DEMO: "true",
        SUPABASE_URL: "",
        SUPABASE_PUBLISHABLE_KEY: "",
        APP_ORIGIN: "http://127.0.0.1:3407",
      },
    },
    {
      command: "npm start -- -H 127.0.0.1 -p 3408",
      url: "http://127.0.0.1:3408",
      env: {
        TAGINBOX_DEMO: "false",
        SUPABASE_URL: "http://127.0.0.1:3409",
        SUPABASE_PUBLISHABLE_KEY: "local-fixture",
        APP_ORIGIN: "http://127.0.0.1:3408",
      },
    },
  ],
});
