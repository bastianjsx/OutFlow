import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { db } from "../../src/config/db.js";
import { GMAIL_SCOPE } from "../../src/config/gmail.js";
import { decryptToken, encryptToken } from "../../src/services/gmail/tokenCrypto.js";
import { api, createUser } from "../helpers.js";
import { apiError, reply, startFakeGoogle, type FakeGoogle } from "./fakeGoogle.js";

let google: FakeGoogle;
let normal: Pick<FakeGoogle, "token" | "revoke" | "intercept" | "email">;
const log = vi.spyOn(console, "error").mockImplementation(() => {});

beforeAll(async () => {
  google = await startFakeGoogle();
  normal = { ...google };
});
beforeEach(() => {
  const { token, revoke, intercept, email } = normal;
  Object.assign(google, { token, revoke, intercept, email, requests: [] });
});
afterAll(() => google.close());

type Auth = Awaited<ReturnType<typeof createUser>>["auth"];

async function connect(auth: Auth) {
  const res = await api.get("/api/gmail/connect").set(auth);
  expect(res.status).toBe(200);
  const url = new URL(res.body.data.url);
  const cookie = res.headers["set-cookie"][0];
  return { url, state: url.searchParams.get("state")!, cookie };
}

async function callback(query: Record<string, string>, cookie?: string) {
  const request = api.get("/api/gmail/callback").query(query);
  if (cookie) request.set("Cookie", cookie.split(";")[0]);
  const res = await request;
  expect(res.status).toBe(302);
  const url = new URL(res.headers.location);
  expect(url.origin + url.pathname).toBe("http://localhost:5173/settings");
  expect([...url.searchParams.keys()]).toEqual(["gmail"]); // nothing else, such as a token
  return url.searchParams.get("gmail");
}

async function connectFully(auth: Auth) {
  const { state, cookie } = await connect(auth);
  expect(await callback({ state, code: "code-1" }, cookie)).toBe("connected");
}

const status = async (auth: Auth) => (await api.get("/api/gmail/status").set(auth)).body.data;

it("asks Google for read-only Gmail access and sets a safe cookie", async () => {
  const { auth } = await createUser();
  const { url, cookie } = await connect(auth);
  expect(url.origin).toBe("https://accounts.google.com");
  expect(Object.fromEntries(url.searchParams)).toMatchObject({
    scope: GMAIL_SCOPE,
    access_type: "offline",
    prompt: "consent",
    client_id: "gmail-test-client",
  });
  expect(cookie).toMatch(/HttpOnly/);
  expect(cookie).toMatch(/SameSite=Lax/);
});

it("allows the cookie only for connect, and only from the frontend", async () => {
  const preflight = (path: string) =>
    api
      .options(path)
      .set({ Origin: "http://localhost:5173", "Access-Control-Request-Method": "GET" });
  const connectHeaders = (await preflight("/api/gmail/connect")).headers;
  expect(connectHeaders["access-control-allow-credentials"]).toBe("true");
  expect(connectHeaders["access-control-allow-origin"]).toBe("http://localhost:5173");
  const other = (await preflight("/api/gmail/status")).headers;
  expect(other["access-control-allow-credentials"]).toBeUndefined();
});

it("connects with a valid state and saves only an encrypted token", async () => {
  const { user, auth } = await createUser();
  expect(await status(auth)).toMatchObject({ status: "NOT_CONNECTED", email: null });
  await connectFully(auth);
  expect(await status(auth)).toMatchObject({ status: "CONNECTED", email: "budi@gmail.com" });

  const saved = await db.gmailConnection.findUniqueOrThrow({ where: { userId: user.id } });
  expect(JSON.stringify(saved)).not.toContain("refresh-1");
  expect(decryptToken(saved.encryptedRefreshToken, user.id)).toBe("refresh-1");
});

it("refuses an expired, reused, unknown or missing state", async () => {
  const { user, auth } = await createUser();
  const expired = await connect(auth);
  await db.gmailOAuthState.updateMany({
    where: { userId: user.id },
    data: { expiresAt: new Date(Date.now() - 1000) },
  });
  expect(await callback({ state: expired.state, code: "c" }, expired.cookie)).toBe("invalid_state");
  expect(await callback({ state: "unknown", code: "c" }, expired.cookie)).toBe("invalid_state");
  expect(await callback({ code: "c" }, expired.cookie)).toBe("invalid_state");
  expect((await status(auth)).status).toBe("NOT_CONNECTED");

  const used = await connect(auth);
  // Two at the same moment: only one may work.
  const results = await Promise.all([
    callback({ state: used.state, code: "c" }, used.cookie),
    callback({ state: used.state, code: "c" }, used.cookie),
  ]);
  expect(results.sort()).toEqual(["connected", "invalid_state"]);
  expect(await callback({ state: used.state, code: "c" }, used.cookie)).toBe("invalid_state");
});

it("refuses a state from another browser", async () => {
  const attacker = await createUser();
  const victim = await createUser();
  const attackerLink = await connect(attacker.auth);
  const victimLink = await connect(victim.auth);

  expect(await callback({ state: attackerLink.state, code: "c" }, victimLink.cookie)).toBe("invalid_state");
  const again = await connect(attacker.auth);
  expect(await callback({ state: again.state, code: "c" })).toBe("invalid_state");
  expect((await status(attacker.auth)).status).toBe("NOT_CONNECTED");
});

it("handles cancel, a missing permission and a missing refresh token", async () => {
  const { auth } = await createUser();
  let flow = await connect(auth);
  expect(await callback({ state: flow.state, error: "access_denied" }, flow.cookie)).toBe("cancelled");

  google.token = () => reply(200, { access_token: "a", refresh_token: "r", scope: "openid" });
  flow = await connect(auth);
  expect(await callback({ state: flow.state, code: "c" }, flow.cookie)).toBe("missing_permission");

  google.token = () => reply(200, { access_token: "a", scope: GMAIL_SCOPE });
  flow = await connect(auth);
  expect(await callback({ state: flow.state, code: "c" }, flow.cookie)).toBe("missing_refresh_token");

  google.token = normal.token;
  google.intercept = async (path) =>
    path.endsWith("/profile") ? apiError(403, "accessNotConfigured") : undefined;
  flow = await connect(auth);
  expect(await callback({ state: flow.state, code: "c" }, flow.cookie)).toBe("gmail_api_disabled");
  expect((await status(auth)).status).toBe("NOT_CONNECTED");
});

it("never logs tokens or codes when Google fails", async () => {
  const { auth } = await createUser();
  google.token = () => reply(400, { error: "invalid_grant" });
  log.mockClear();
  const flow = await connect(auth);
  expect(await callback({ state: flow.state, code: "secret-code" }, flow.cookie)).toBe("failed");
  expect(log).toHaveBeenCalled();
  expect(JSON.stringify(log.mock.calls)).not.toMatch(/secret|refresh-1|access-1/);
});

it("revokes the old token only when the Gmail account changes", async () => {
  const { user, auth } = await createUser();
  await connectFully(auth);
  await db.gmailConnection.update({ where: { userId: user.id }, data: { lastSyncedAt: new Date() } });

  await connectFully(auth);
  expect(google.calls("/revoke")).toHaveLength(0);
  expect((await status(auth)).lastSyncedAt).not.toBeNull();

  google.email = "other@gmail.com";
  await connectFully(auth);
  expect(google.calls("/revoke")).toHaveLength(1);
  expect(await status(auth)).toMatchObject({ email: "other@gmail.com", lastSyncedAt: null });
});

it("disconnect deletes the token even if Google's revoke fails", async () => {
  const { user, auth } = await createUser();
  await connectFully(auth);
  google.revoke = () => reply(400, { error: "invalid_token" });

  expect((await api.delete("/api/gmail/disconnect").set(auth)).status).toBe(204);
  expect(google.calls("/revoke")).toHaveLength(1);
  expect(await db.gmailConnection.count({ where: { userId: user.id } })).toBe(0);
  expect((await api.delete("/api/gmail/disconnect").set(auth)).status).toBe(404);
});

it("encryption uses a new IV each time and detects changes", () => {
  const a = encryptToken("secret", "user-1");
  expect(a).not.toBe(encryptToken("secret", "user-1"));
  expect(decryptToken(a, "user-1")).toBe("secret");
  expect(() => decryptToken(a, "user-2")).toThrow();
  const changed = Buffer.from(a, "base64");
  changed[changed.length - 1] ^= 1;
  expect(() => decryptToken(changed.toString("base64"), "user-1")).toThrow();
});
