import { Router } from "express";
import { z } from "zod";
import { Category } from "../generated/prisma/enums.js";
import { AppError } from "../middleware/errorHandler.js";
import { currentUser, requireAuth } from "../middleware/requireAuth.js";
import {
  createTransaction,
  deleteTransaction,
  getTransaction,
  listTransactions,
  updateTransaction,
} from "../services/transactionService.js";

export const transactionsRouter = Router();

transactionsRouter.use(requireAuth);

const MAX_AMOUNT = 2_147_483_647; // the largest number the database column can hold

// PostgreSQL cannot store the invisible "null character", so refuse it here.
const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .refine((value) => !value.includes("\0"), "Contains an invalid character");

const date = z.iso
  .date("Must be a real date in the format YYYY-MM-DD")
  .refine((value) => value >= "1900-01-01", "Must be 1900-01-01 or later");

// strictObject refuses unknown fields, so the client cannot send "source" or "userId".
export const createSchema = z.strictObject({
  merchant: text(200).min(1, "Is required"),
  description: text(1000)
    .transform((value) => value || null) // save an empty description as null
    .nullable()
    .optional(),
  amount: z.number().int().positive().max(MAX_AMOUNT),
  date,
  category: z.enum(Category),
  isExcluded: z.boolean().optional(),
  paymentMethod: text(100)
    .transform((value) => value || null)
    .nullable()
    .optional(),
});

const updateSchema = createSchema
  .partial()
  .refine((body) => Object.keys(body).length > 0, "Send at least one field to change");

const listSchema = z
  .strictObject({
    category: z.enum(Category).optional(),
    from: date.optional(),
    to: date.optional(),
    search: text(200).optional(),
    sortBy: z.enum(["date", "amount"]).default("date"),
    order: z.enum(["asc", "desc"]).default("desc"),
    page: z.coerce.number().int().min(1).max(100_000).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(20),
  })
  .refine((query) => !query.from || !query.to || query.from <= query.to, {
    path: ["from"],
    message: "Must not be after 'to'",
  });

// An ID that is not a UUID cannot exist, so answer 404 without asking the database.
transactionsRouter.param("id", (_req, _res, next, id) => {
  if (!z.uuid().safeParse(id).success) throw new AppError(404, "Transaction not found");
  next();
});

transactionsRouter.get("/", async (req, res) => {
  const filters = listSchema.parse(req.query);
  res.json({ data: await listTransactions(currentUser(res).id, filters) });
});

transactionsRouter.get("/:id", async (req, res) => {
  res.json({ data: await getTransaction(currentUser(res).id, req.params.id) });
});

transactionsRouter.post("/", async (req, res) => {
  const input = createSchema.parse(req.body);
  res.status(201).json({ data: await createTransaction(currentUser(res).id, input) });
});

transactionsRouter.patch("/:id", async (req, res) => {
  const input = updateSchema.parse(req.body);
  res.json({ data: await updateTransaction(currentUser(res).id, req.params.id, input) });
});

transactionsRouter.delete("/:id", async (req, res) => {
  await deleteTransaction(currentUser(res).id, req.params.id);
  res.status(204).end();
});
