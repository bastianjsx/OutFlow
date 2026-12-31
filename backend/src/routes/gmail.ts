import { Router, type CookieOptions } from "express";
import { z } from "zod";
import { env } from "../config/env.js";
import { ReceiptStatus } from "../generated/prisma/enums.js";
import { AppError } from "../middleware/errorHandler.js";
import { currentUser, requireAuth } from "../middleware/requireAuth.js";
import { isDemoUser } from "../services/demoService.js";
import {
  disconnect,
  finishConnection,
  getConnectionStatus,
  startConnection,
  STATE_LIFETIME_MS,
  type ConnectionResult,
} from "../services/gmail/connectionService.js";
import {
  confirmReceipt,
  confirmReceipts,
  getReceipt,
  listReceipts,
  rejectReceipt,
  undoReject,
  updateReceipt,
} from "../services/gmail/receiptService.js";
import { getLatestSync, startSync } from "../services/gmail/syncService.js";
import { isCurrencyCode } from "../services/gmail/validateReceipt.js";
import { createSchema } from "./transactions.js";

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
  if (isDemoUser(currentUser(res))) {
    throw new AppError(403, "Gmail cannot be connected in the demo. Sign in with Google to use it");
  }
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

// The sync continues after this response. Follow it with GET /sync-status.
gmailRouter.post("/sync", async (_req, res) => {
  res.status(202).json({ data: await startSync(currentUser(res).id) });
});

// Reads the emails of waiting receipts again. Follow it with GET /sync-status too.
gmailRouter.post("/receipts/read-again", async (_req, res) => {
  res.status(202).json({ data: await startSync(currentUser(res).id, "again") });
});

gmailRouter.get("/sync-status", async (_req, res) => {
  res.json({ data: await getLatestSync(currentUser(res).id) });
});

const listSchema = z.strictObject({
  status: z.enum(ReceiptStatus).optional(),
  order: z.enum(["asc", "desc"]).default("desc"),
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

// Uses the same rules as normal transactions where the fields are the same.
const { merchant, description, amount: rupiah, date, category } = createSchema.shape;
const updateSchema = z
  .strictObject({
    merchant,
    description,
    amount: z.number().positive().max(999_999_999_999).multipleOf(0.001),
    currency: z.string().toUpperCase().refine(isCurrencyCode, "Must be a currency code, such as IDR"),
    amountIdr: rupiah.nullable(),
    date,
    category,
  })
  .partial()
  .refine((body) => Object.keys(body).length > 0, "Send at least one field to change");

gmailRouter.param("id", (_req, _res, next, id) => {
  if (!z.uuid().safeParse(id).success) throw new AppError(404, "Receipt not found");
  next();
});

gmailRouter.get("/receipts", async (req, res) => {
  const query = listSchema.parse(req.query);
  res.json({ data: await listReceipts(currentUser(res).id, query) });
});

// Either some receipts, or all that wait for review.
const confirmManySchema = z.union([
  z.strictObject({ ids: z.array(z.uuid()).min(1).max(500) }),
  z.strictObject({ all: z.literal(true) }),
]);

gmailRouter.post("/receipts/confirm", async (req, res) => {
  const body = confirmManySchema.parse(req.body);
  const ids = "ids" in body ? body.ids : undefined;
  res.json({ data: await confirmReceipts(currentUser(res).id, ids) });
});

gmailRouter.get("/receipts/:id", async (req, res) => {
  res.json({ data: await getReceipt(currentUser(res).id, req.params.id) });
});

gmailRouter.patch("/receipts/:id", async (req, res) => {
  const input = updateSchema.parse(req.body);
  res.json({ data: await updateReceipt(currentUser(res).id, req.params.id, input) });
});

gmailRouter.post("/receipts/:id/confirm", async (req, res) => {
  res.status(201).json({ data: await confirmReceipt(currentUser(res).id, req.params.id) });
});

gmailRouter.post("/receipts/:id/undo-reject", async (req, res) => {
  res.json({ data: await undoReject(currentUser(res).id, req.params.id) });
});

gmailRouter.post("/receipts/:id/reject", async (req, res) => {
  res.json({ data: await rejectReceipt(currentUser(res).id, req.params.id) });
});
