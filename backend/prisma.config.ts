import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  // Read directly from process.env so "prisma generate" also works without a .env file.
  // Migrations do not work through a shared connection (Supabase port 6543), so they can have
  // their own address.
  datasource: { url: process.env.DIRECT_URL || process.env.DATABASE_URL || "" },
});
