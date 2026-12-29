import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "e2e",
  timeout: 120000,
  expect: { timeout: 15000 },
  workers: 1,
  use: {
    actionTimeout: 12000,
    baseURL: "http://127.0.0.1:3123",
    channel: process.env.LOCAL_CHROME ? "chrome" : undefined,
  },
  webServer: [
    {
      command: "node e2e/services.mjs",
      url: "http://127.0.0.1:55378",
      timeout: 60000,
    },
    {
      command: "next dev --webpack -H 127.0.0.1 -p 3123",
      url: "http://127.0.0.1:3123",
      timeout: 120000,
      env: {
        DB_POOL_SINGLE: "1",
        NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:55378",
        NEXT_PUBLIC_SUPABASE_ANON_KEY: "fixture",
        SUPABASE_SERVICE_ROLE_KEY: "fixture",
        DATABASE_URL: "postgres://postgres:postgres@127.0.0.1:55377/postgres",
        OPENAI_API_KEY: "fixture",
        NODE_OPTIONS: "--require=./e2e/provider.cjs",
      },
    },
  ],
});
