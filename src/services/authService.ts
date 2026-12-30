import jwt from "jsonwebtoken";
import { db } from "../config/db.js";
import { env } from "../config/env.js";
import { Prisma, type User } from "../generated/prisma/client.js";
import { AppError } from "../middleware/errorHandler.js";
import { verifyGoogleToken } from "./googleService.js";

export async function signInWithGoogle(idToken: string) {
  const profile = await verifyGoogleToken(idToken);

  try {
    // Finds the user by googleId, or creates one if there is none.
    const user = await db.user.upsert({
      where: { googleId: profile.googleId },
      update: {},
      create: profile,
    });
    return { token: createToken(user.id), user: toUserResponse(user) };
  } catch (error) {
    // P2002 = unique rule broken: the email belongs to a different Google account.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new AppError(400, "This email is already used by another account");
    }
    throw error;
  }
}

export function createToken(userId: string) {
  return jwt.sign({}, env.JWT_SECRET, { subject: userId, expiresIn: "7d" });
}

// Returns the user that a token belongs to, or null if the token is not valid.
export async function findUserByToken(token: string) {
  let userId;
  try {
    userId = jwt.verify(token, env.JWT_SECRET, { algorithms: ["HS256"] }).sub;
  } catch {
    return null;
  }
  if (typeof userId !== "string") return null;
  return db.user.findUnique({ where: { id: userId } });
}

export function toUserResponse(user: User) {
  const { id, email, name, picture, createdAt, updatedAt } = user;
  return { id, email, name, picture, createdAt, updatedAt };
}
