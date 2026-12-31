import { PrismaPg } from "@prisma/adapter-pg";
import { attachDatabasePool } from "@vercel/functions";
import pg from "pg";
import { PrismaClient } from "../generated/prisma/client.js";
import { env } from "./env.js";

// Free databases allow few connections, and Vercel can run several copies of this app. So use
// few, and give them back soon: a copy that waits must not keep them from the others.
const pool = new pg.Pool({ connectionString: env.DATABASE_URL, max: 3, idleTimeoutMillis: 5000 });
attachDatabasePool(pool); // lets Vercel close unused connections before it pauses a copy

export const db = new PrismaClient({ adapter: new PrismaPg(pool) });
