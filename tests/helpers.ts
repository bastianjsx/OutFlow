import { randomUUID } from "node:crypto";
import request from "supertest";
import { app } from "../src/app.js";
import { db } from "../src/config/db.js";
import { createToken } from "../src/services/authService.js";

export const api = request(app);

// Each test makes its own users, so tests never see each other's data.
export async function createUser() {
  const id = randomUUID();
  const user = await db.user.create({
    data: { id, googleId: `google-${id}`, email: `${id}@example.com`, name: "Test User" },
  });
  return { user, auth: { Authorization: `Bearer ${createToken(id)}` } };
}
