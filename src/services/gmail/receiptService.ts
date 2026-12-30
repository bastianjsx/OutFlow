import { ZodError } from "zod";
import { db } from "../../config/db.js";
import {
  Prisma,
  type Category,
  type ImportedReceipt,
  type ReceiptStatus,
} from "../../generated/prisma/client.js";
import { AppError } from "../../middleware/errorHandler.js";
import { createSchema } from "../../routes/transactions.js";
import { createTransaction } from "../transactionService.js";
import { findDuplicate } from "./duplicates.js";
import type { ReviewFlag } from "./receiptTypes.js";

export type ReceiptChanges = {
  merchant?: string;
  description?: string | null;
  amount?: number;
  currency?: string;
  amountIdr?: number | null;
  date?: string;
  category?: Category;
};

type ListOptions = { status?: ReceiptStatus; page: number; pageSize: number };

export async function listReceipts(userId: string, { status, page, pageSize }: ListOptions) {
  // Emails that are not purchases are hidden unless you ask for them.
  const where = { userId, status: status ?? { not: "SKIPPED" as const } };
  const [receipts, total] = await Promise.all([
    db.importedReceipt.findMany({
      where,
      orderBy: [{ receivedAt: "desc" }, { id: "asc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    db.importedReceipt.count({ where }),
  ]);
  return { items: receipts.map(toReceiptResponse), page, pageSize, total };
}

export async function getReceipt(userId: string, id: string) {
  const receipt = await db.importedReceipt.findFirst({ where: { id, userId } });
  if (!receipt) throw new AppError(404, "Receipt not found");
  return toReceiptResponse(receipt);
}

// When the user fills in a field, its warnings are solved.
const FLAGS_SOLVED_BY: Partial<Record<keyof ReceiptChanges, ReviewFlag[]>> = {
  merchant: ["MERCHANT_FROM_SENDER"],
  amount: ["MISSING_AMOUNT", "AMBIGUOUS_TOTAL", "DETAILS_IN_ATTACHMENT"],
  currency: ["MISSING_CURRENCY", "AMBIGUOUS_CURRENCY"],
  date: ["DATE_FROM_EMAIL", "AMBIGUOUS_DATE"],
  category: ["UNCERTAIN_CATEGORY"],
};

export async function updateReceipt(userId: string, id: string, changes: ReceiptChanges) {
  return db.$transaction(async (tx) => {
    const receipt = await lockPendingReceipt(tx, userId, id);

    const { amount, date, ...rest } = changes;
    const updated = {
      ...receipt,
      ...withoutUndefined(rest),
      ...(amount !== undefined && { amount: new Prisma.Decimal(amount) }),
      ...(date !== undefined && { date: new Date(date) }),
    };
    if (updated.currency === "IDR") updated.amountIdr = null; // "amount" is already rupiah

    const solved = Object.keys(changes).flatMap(
      (field) => FLAGS_SOLVED_BY[field as keyof ReceiptChanges] ?? [],
    ) as string[];
    const duplicate = await findDuplicate(tx, updated);
    const flags = receipt.flags.filter((flag) => !solved.includes(flag) && flag !== "POSSIBLE_DUPLICATE");
    if (duplicate.duplicateReceiptId || duplicate.duplicateTransactionId) flags.push("POSSIBLE_DUPLICATE");

    const { merchant, description, currency, amountIdr, category } = updated;
    return toReceiptResponse(
      await tx.importedReceipt.update({
        where: { id },
        data: {
          merchant, description, currency, amountIdr, category,
          amount: updated.amount,
          date: updated.date,
          flags,
          ...duplicate,
        },
      }),
    );
  });
}

export async function confirmReceipt(userId: string, id: string) {
  // One database transaction: if anything fails, nothing is saved.
  return db.$transaction(async (tx) => {
    const receipt = await lockPendingReceipt(tx, userId, id);
    const transaction = await createTransaction(userId, toTransactionInput(receipt), "EMAIL", tx);
    const confirmed = await tx.importedReceipt.update({
      where: { id },
      data: { status: "CONFIRMED", transactionId: transaction.id },
    });
    return { receipt: toReceiptResponse(confirmed), transaction };
  });
}

export async function rejectReceipt(userId: string, id: string) {
  return db.$transaction(async (tx) => {
    await lockPendingReceipt(tx, userId, id);
    return toReceiptResponse(
      await tx.importedReceipt.update({ where: { id }, data: { status: "REJECTED" } }),
    );
  });
}

// Locks the row, so two requests for the same receipt run one after the other.
// The second one then sees the new status and gets 409.
async function lockPendingReceipt(tx: Prisma.TransactionClient, userId: string, id: string) {
  await tx.$queryRaw`SELECT id FROM "ImportedReceipt" WHERE id = ${id} AND "userId" = ${userId} FOR UPDATE`;
  const receipt = await tx.importedReceipt.findFirst({ where: { id, userId } });
  if (!receipt) throw new AppError(404, "Receipt not found");
  if (receipt.status !== "PENDING_REVIEW") {
    throw new AppError(409, `This receipt is already ${receipt.status}`);
  }
  return receipt;
}

function toTransactionInput(receipt: ImportedReceipt) {
  const isRupiah = receipt.currency === "IDR";
  const missing: [field: string, message: string][] = [];
  if (!receipt.amount) missing.push(["amount", "Is required"]);
  if (!receipt.currency) missing.push(["currency", "Is required"]);
  if (receipt.currency && !isRupiah && !receipt.amountIdr) {
    missing.push(["amountIdr", `Enter the amount in rupiah, because this receipt is in ${receipt.currency}`]);
  }
  if (missing.length > 0) {
    throw new ZodError(missing.map(([field, message]) => ({ code: "custom", path: [field], message, input: null })));
  }

  // The same check as for a manual transaction. Throws a 400 error if something is wrong.
  return createSchema.parse({
    merchant: receipt.merchant,
    description: receipt.description,
    amount: isRupiah ? receipt.amount?.toNumber() : receipt.amountIdr,
    date: receipt.date?.toISOString().slice(0, 10),
    category: receipt.category,
  });
}

function withoutUndefined<T extends object>(value: T) {
  return Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined)) as {
    [Key in keyof T]?: Exclude<T[Key], undefined>;
  };
}

function toReceiptResponse(receipt: ImportedReceipt) {
  const { userId, amount, date, ...rest } = receipt;
  return {
    ...rest,
    amount: amount?.toNumber() ?? null,
    date: date?.toISOString().slice(0, 10) ?? null,
  };
}
