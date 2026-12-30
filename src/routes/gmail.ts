import { Router, type CookieOptions } from "express";
import { env } from "../config/env.js";
import { currentUser, requireAuth } from "../middleware/requireAuth.js";
import {
  disconnect,
  finishConnection,
  getConnectionStatus,
  startConnection,
  STATE_LIFETIME_MS,
  type ConnectionResult,
} from "../services/gmail/connectionService.js";

export const gmailRouter = Router();

const COOKIE_NAME = "gmail_connect";
const cookieOptions: CookieOptions = {
  httpOnly: true,
  sameSite: "lax",
  secure: env.GMAIL_REDIRECT_URI.startsWith("https:"),
  path: "/api/gmail/callback",
};

// Public: Google sends the browser here without a JWT. The user comes from "state".
gmailRouter.get("/callback", async (req, res) => {
  const text = (value: unknown) => (typeof value === "string" && value ? value : undefined);
  let result: ConnectionResult;
  try {
    result = await finishConnection({
      state: text(req.query.state),
      code: text(req.query.code),
      error: text(req.query.error),
      browserValue: readCookie(req.headers.cookie),
    });
  } catch (error) {
    console.error("Gmail callback failed:", error instanceof Error ? error.name : "unknown");
    result = "failed";
  }

  const url = new URL(env.GMAIL_RESULT_URL);
  url.searchParams.set("gmail", result);
  res.clearCookie(COOKIE_NAME, cookieOptions);
  res.set({ "Referrer-Policy": "no-referrer", "Cache-Control": "no-store" });
  res.redirect(url.toString());
});

function readCookie(header = "") {
  const pair = header.split("; ").find((item) => item.startsWith(`${COOKIE_NAME}=`));
  return pair?.slice(COOKIE_NAME.length + 1);
}

// Every endpoint below needs a JWT.
gmailRouter.use(requireAuth);

gmailRouter.get("/connect", async (_req, res) => {
  const { url, browserValue } = await startConnection(currentUser(res).id);
  res.cookie(COOKIE_NAME, browserValue, { ...cookieOptions, maxAge: STATE_LIFETIME_MS });
  res.json({ data: { url } });
});

gmailRouter.get("/status", async (_req, res) => {
  res.json({ data: await getConnectionStatus(currentUser(res).id) });
});

gmailRouter.delete("/disconnect", async (_req, res) => {
  await disconnect(currentUser(res).id);
  res.status(204).end();
});
