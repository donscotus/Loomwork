import { defineConfig } from "@playwright/test";
const env = { DATABASE_URL: process.env.TEST_DATABASE_URL || "postgres://postgres@localhost:5432/loomwork_test", APP_URL: "http://localhost:3100", ENCRYPTION_KEY: Buffer.alloc(32, 7).toString("base64"), CRON_SECRET: "cron-test",
  GOOGLE_CLIENT_ID: "test-client", GOOGLE_CLIENT_SECRET: "test-secret", GOOGLE_TOKEN_URL: "http://localhost:4010/token", GOOGLE_API_URL: "http://localhost:4010", GOOGLE_CHAT_TEST_URL: "http://localhost:4010/chat" };
export default defineConfig({
  testDir: "e2e", workers: 1, timeout: 60000, reporter: "line",
  use: { launchOptions: process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {} },
  webServer: [{ command: "node e2e/fake-google.mjs", port: 4010 }, { command: "tsx scripts/migrate.ts && psql \"$DATABASE_URL\" -qc 'delete from loom.rate_limits' && next start -p 3100", port: 3100, env, timeout: 60000 }],
});
