import "dotenv/config";
import { defineConfig } from "vitest/config";

const TEST_DATABASE = "/outflow_test";

if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is missing. Check your .env file.");

// Tests use the same PostgreSQL server, but always a different database.
const url = new URL(process.env.DATABASE_URL);
if (url.pathname === TEST_DATABASE) {
  throw new Error("DATABASE_URL must be your real database, not outflow_test.");
}
url.pathname = TEST_DATABASE;

// Set here so that every test, and tests/globalSetup.ts, sees the test values.
const testEnv = {
  NODE_ENV: "test",
  DATABASE_URL: url.toString(),
  DIRECT_URL: url.toString(), // or migrations would use the one in .env, your real database
  JWT_SECRET: "only-for-tests-only-for-tests-only-for-tests",
  GOOGLE_CLIENT_ID: "test.apps.googleusercontent.com",
  FRONTEND_URL: "http://localhost:5173",
  GMAIL_CLIENT_ID: "gmail-test-client",
  GMAIL_CLIENT_SECRET: "gmail-test-secret",
  GMAIL_REDIRECT_URI: "http://localhost:3000/api/gmail/callback",
  GMAIL_RESULT_URL: "http://localhost:5173/settings",
  GMAIL_TOKEN_KEY: "ab".repeat(32),
  GMAIL_SYNC_DAYS: "90",
  GMAIL_SYNC_MAX_MESSAGES: "200",
  CRON_SECRET: "only-for-tests-only-for-tests-only-for-tests",
};
Object.assign(process.env, testEnv);

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    globalSetup: "tests/globalSetup.ts",
    env: testEnv,
  },
});
