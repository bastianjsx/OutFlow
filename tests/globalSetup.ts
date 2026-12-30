import { execSync } from "node:child_process";
import pg from "pg";

// Runs once before all tests: creates the test database, updates its tables, empties it.
export default async function setup() {
  const connectionString = process.env.DATABASE_URL ?? "";
  if (new URL(connectionString).pathname !== "/outflow_test") {
    throw new Error("Refusing to run: tests may only use the outflow_test database.");
  }

  execSync("npx prisma migrate deploy", { stdio: "pipe" });

  const client = new pg.Client({ connectionString });
  await client.connect();
  await client.query('TRUNCATE "User" CASCADE');
  await client.end();
}
