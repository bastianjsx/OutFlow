import type { RequestHandler, Response } from "express";
import type { User } from "../generated/prisma/client.js";
import { findUserByToken } from "../services/authService.js";
import { AppError } from "./errorHandler.js";

export const requireAuth: RequestHandler = async (req, res, next) => {
  const [scheme, token] = (req.headers.authorization ?? "").split(" ");
  if (scheme?.toLowerCase() !== "bearer" || !token) {
    throw new AppError(401, "Missing token");
  }

  const user = await findUserByToken(token);
  if (!user) throw new AppError(401, "Invalid or expired token");

  res.locals.user = user;
  next();
};

// Use only in routes that come after requireAuth.
export function currentUser(res: Response): User {
  return res.locals.user;
}
