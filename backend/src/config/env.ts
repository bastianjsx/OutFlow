import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  DATABASE_URL: z.string().min(1, "is required"),
  JWT_SECRET: z.string().min(32, "must be at least 32 characters"),
  GOOGLE_CLIENT_ID: z.string().min(1, "is required"),
  // Keep only the origin, so "http://localhost:5173/" also works.
  FRONTEND_URL: z.url("must be a full address").transform((url) => new URL(url).origin),

  // Gmail import. This uses a different Google Cloud project than sign-in.
  GMAIL_CLIENT_ID: z.string().min(1, "is required"),
  GMAIL_CLIENT_SECRET: z.string().min(1, "is required"),
  GMAIL_REDIRECT_URI: z.url("must be a full address"),
  GMAIL_RESULT_URL: z.url("must be a full address"),
  GMAIL_TOKEN_KEY: z.string().regex(/^[0-9a-f]{64}$/i, "must be 64 hexadecimal characters"),
  GMAIL_SYNC_DAYS: z.coerce.number().int().min(1).max(3650).default(90),
  GMAIL_SYNC_MAX_MESSAGES: z.coerce.number().int().min(1).max(2000).default(200),

  // Allows the daily automatic sync. Empty: no automatic sync.
  CRON_SECRET: z.union([z.literal(""), z.string().min(32, "must be at least 32 characters")]).default(""),
});

// Pasted values often have an invisible space or line break at the end.
const trimmed = Object.fromEntries(
  Object.entries(process.env).map(([name, value]) => [name, value?.trim()]),
);
const result = envSchema.safeParse(trimmed);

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
