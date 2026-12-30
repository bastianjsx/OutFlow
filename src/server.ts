import { app } from "./app.js";
import { db } from "./config/db.js";
import { env } from "./config/env.js";
import { failInterruptedSyncs } from "./services/gmail/syncService.js";

try {
  await db.$queryRaw`SELECT 1`;
} catch {
  console.error("Cannot start: could not connect to the database.");
  console.error("Is PostgreSQL running, and is DATABASE_URL in .env correct?");
  process.exit(1);
}

await failInterruptedSyncs();

app.listen(env.PORT, (error) => {
  if (error) {
    console.error(`Cannot start on port ${env.PORT}: ${error.message}`);
    process.exit(1);
  }
  console.log(`Database connected. Server running at http://localhost:${env.PORT}`);
});
