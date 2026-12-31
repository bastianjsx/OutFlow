import { createHash, timingSafeEqual } from "node:crypto";
import { Router } from "express";
import { env } from "../config/env.js";
import { AppError } from "../middleware/errorHandler.js";
import { confirmOldReceipts } from "../services/gmail/receiptService.js";
import { startAllSyncs } from "../services/gmail/syncService.js";
import { removeOldDeleted } from "../services/undoDelete.js";

export const cronRouter = Router();

// Vercel calls this once a day (see vercel.json) and sends CRON_SECRET. Nobody else may start it.
cronRouter.get("/sync", async (req, res) => {
  const expected = `Bearer ${env.CRON_SECRET}`;
  if (!env.CRON_SECRET || !isSame(req.headers.authorization ?? "", expected)) {
    throw new AppError(401, "Not allowed");
  }
  const started = await startAllSyncs();
  await removeOldDeleted();
  res.status(202).json({ data: { started, confirmed: await confirmOldReceipts() } });
});

// Compares in constant time, so the answer time says nothing about the secret.
function isSame(a: string, b: string) {
  const hash = (text: string) => createHash("sha256").update(text).digest();
  return timingSafeEqual(hash(a), hash(b));
}
