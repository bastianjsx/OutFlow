import { Router } from "express";
import { currentUser, requireAuth } from "../middleware/requireAuth.js";
import { getSummary } from "../services/summaryService.js";

export const summaryRouter = Router();

summaryRouter.get("/", requireAuth, async (_req, res) => {
  res.json({ data: await getSummary(currentUser(res).id) });
});
