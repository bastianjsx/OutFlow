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
  JWT_SECRET: "only-for-tests-only-for-tests-only-for-tests",
  GOOGLE_CLIENT_ID: "test.apps.googleusercontent.com",
  FRONTEND_URL: "http://localhost:5173",
};
Object.assign(process.env, testEnv);

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    globalSetup: "tests/globalSetup.ts",
    env: testEnv,
  },
});
