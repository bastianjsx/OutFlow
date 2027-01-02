import { Router } from "express";
import { z } from "zod";
import { currentUser, requireAuth } from "../middleware/requireAuth.js";
import { getSummary } from "../services/summaryService.js";

export const summaryRouter = Router();

const querySchema = z.strictObject({
  month: z
    .string()
    .regex(/^(?:19|20)\d{2}-(?:0[1-9]|1[0-2])$/, "Must be a month in the format YYYY-MM")
    .optional(),
});

summaryRouter.get("/", requireAuth, async (req, res) => {
  const { month } = querySchema.parse(req.query);
  res.json({ data: await getSummary(currentUser(res).id, new Date(), month) });
});
