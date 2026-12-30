import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  // Read directly from process.env so "prisma generate" also works without a .env file.
  datasource: { url: process.env.DATABASE_URL ?? "" },
});
