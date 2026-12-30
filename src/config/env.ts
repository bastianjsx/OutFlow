import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
  // Defaults to production, so development-only pages stay off unless asked for.
  NODE_ENV: z.enum(["development", "test", "production"]).default("production"),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  DATABASE_URL: z.string().min(1, "is required"),
  JWT_SECRET: z.string().min(32, "must be at least 32 characters"),
  GOOGLE_CLIENT_ID: z.string().min(1, "is required"),
  // Keep only the origin, so "http://localhost:5173/" also works.
  FRONTEND_URL: z.url("must be a full address").transform((url) => new URL(url).origin),
});

const result = envSchema.safeParse(process.env);

if (!result.success) {
  console.error("Cannot start: problem with environment variables. Check your .env file.");
  for (const issue of result.error.issues) {
    const name = String(issue.path[0]);
    // Print names only, never values, because they can be secrets.
    console.error(`  - ${name}: ${process.env[name] ? issue.message : "is missing"}`);
  }
  process.exit(1);
}

export const env = result.data;
