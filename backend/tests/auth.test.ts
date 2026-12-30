import jwt from "jsonwebtoken";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "../src/config/db.js";
import { env } from "../src/config/env.js";
import { AppError } from "../src/middleware/errorHandler.js";
import { verifyGoogleToken } from "../src/services/googleService.js";
import { api, createUser } from "./helpers.js";

// Replaces the real Google check with a fake one.
vi.mock("../src/services/googleService.js", () => ({ verifyGoogleToken: vi.fn() }));
const fakeGoogle = vi.mocked(verifyGoogleToken);

beforeEach(() => {
  fakeGoogle.mockReset();
});

describe("Google sign-in", () => {
  const profile = { googleId: "g-1", email: "budi@example.com", name: "Budi", picture: null };

  it("creates a user the first time and finds the same user the second time", async () => {
    fakeGoogle.mockResolvedValue(profile);

    const first = await api.post("/api/auth/google").send({ idToken: "fake" });
    const second = await api.post("/api/auth/google").send({ idToken: "fake" });

    expect(first.status).toBe(200);
    expect(first.body.data.user).toMatchObject({ email: "budi@example.com", name: "Budi" });
    expect(second.body.data.user.id).toBe(first.body.data.user.id);
    expect(await db.user.count({ where: { googleId: "g-1" } })).toBe(1);

    const me = await api
      .get("/api/auth/me")
      .set("Authorization", `Bearer ${second.body.data.token}`);
    expect(me.status).toBe(200);
    expect(me.body.data).toEqual(first.body.data.user);
  });

  it("returns a JWT that is valid for 7 days", async () => {
    fakeGoogle.mockResolvedValue({ ...profile, googleId: "g-2", email: "g2@example.com" });
    const res = await api.post("/api/auth/google").send({ idToken: "fake" });
    const { iat, exp } = jwt.decode(res.body.data.token) as jwt.JwtPayload;
    expect(exp! - iat!).toBe(7 * 24 * 60 * 60);
  });

  it("returns 401 when Google rejects the token", async () => {
    fakeGoogle.mockRejectedValue(new AppError(401, "Invalid Google token"));
    const res = await api.post("/api/auth/google").send({ idToken: "bad" });
    expect(res.status).toBe(401);
  });

  it("returns 400 when the email belongs to another Google account", async () => {
    const { user } = await createUser();
    fakeGoogle.mockResolvedValue({ ...profile, googleId: "g-3", email: user.email });
    const res = await api.post("/api/auth/google").send({ idToken: "fake" });
    expect(res.status).toBe(400);
  });

  it("returns 400 when idToken is missing", async () => {
    expect((await api.post("/api/auth/google").send({})).status).toBe(400);
    expect((await api.post("/api/auth/google")).status).toBe(400);
  });
});

describe("protected endpoints", () => {
  const endpoints = [
    ["get", "/api/auth/me"],
    ["get", "/api/transactions"],
    ["get", "/api/transactions/some-id"],
    ["post", "/api/transactions"],
    ["patch", "/api/transactions/some-id"],
    ["delete", "/api/transactions/some-id"],
    ["get", "/api/summary"],
    ["get", "/api/gmail/connect"],
    ["get", "/api/gmail/status"],
    ["delete", "/api/gmail/disconnect"],
    ["post", "/api/gmail/sync"],
    ["get", "/api/gmail/sync-status"],
    ["get", "/api/gmail/receipts"],
    ["get", "/api/gmail/receipts/some-id"],
    ["patch", "/api/gmail/receipts/some-id"],
    ["post", "/api/gmail/receipts/some-id/confirm"],
    ["post", "/api/gmail/receipts/some-id/reject"],
  ] as const;

  it.each(endpoints)("%s %s returns 401 without a valid token", async (method, path) => {
    const missing = await api[method](path);
    expect(missing.status).toBe(401);
    expect(missing.body).toEqual({ error: { message: "Missing token", details: [] } });

    const bad = await api[method](path).set("Authorization", "Bearer not-a-token");
    expect(bad.status).toBe(401);
  });

  it("rejects tokens that are expired, forged, or for a deleted user", async () => {
    const { user, auth } = await createUser();
    const expired = jwt.sign({}, env.JWT_SECRET, { subject: user.id, expiresIn: -1 });
    const forged = jwt.sign({}, "some-other-secret", { subject: user.id });
    for (const token of [expired, forged]) {
      const res = await api.get("/api/auth/me").set("Authorization", `Bearer ${token}`);
      expect(res.status).toBe(401);
    }

    await db.user.delete({ where: { id: user.id } });
    expect((await api.get("/api/auth/me").set(auth)).status).toBe(401);
  });
});
