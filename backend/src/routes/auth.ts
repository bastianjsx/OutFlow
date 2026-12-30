import { Router } from "express";
import { z } from "zod";
import { currentUser, requireAuth } from "../middleware/requireAuth.js";
import { signInWithGoogle, toUserResponse } from "../services/authService.js";
import { signInToDemo } from "../services/demoService.js";

export const authRouter = Router();

const signInSchema = z.strictObject({ idToken: z.string().min(1) });

authRouter.post("/google", async (req, res) => {
  const { idToken } = signInSchema.parse(req.body);
  res.json({ data: await signInWithGoogle(idToken) });
});

authRouter.post("/demo", async (_req, res) => {
  res.json({ data: await signInToDemo() });
});

authRouter.get("/me", requireAuth, (_req, res) => {
  res.json({ data: toUserResponse(currentUser(res)) });
});
