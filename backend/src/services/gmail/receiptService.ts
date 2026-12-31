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
import { rememberChoice } from "./categoryChoices.js";
import { findDuplicate } from "./duplicates.js";
import { findPaymentSource } from "./paymentSource.js";
import type { ReviewFlag } from "./receiptTypes.js";

type ReceiptChanges = {
  merchant?: string;
  description?: string | null;
  amount?: number;
  currency?: string;
  amountIdr?: number | null;
  date?: string;
  category?: Category;
};

type ListOptions = { status?: ReceiptStatus; order: "asc" | "desc"; page: number; pageSize: number };

// How long you have to review a receipt before it is confirmed automatically.
const REVIEW_TIME_MS = 7 * 86_400_000;

export async function listReceipts(userId: string, { status, order, page, pageSize }: ListOptions) {
  // Emails that are not purchases are hidden unless you ask for them.
  const where = { userId, status: status ?? { not: "SKIPPED" as const } };
  const [receipts, total] = await Promise.all([
    db.importedReceipt.findMany({
      where,
      // The rest decides the order on the same day, so no receipt is shown twice between pages.
      orderBy: [{ date: { sort: order, nulls: "last" } }, { receivedAt: order }, { id: "asc" }],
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
    if (category !== receipt.category) await rememberChoice(tx, receipt, category);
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
    return saveAsTransaction(tx, await lockPendingReceipt(tx, userId, id));
  });
}

async function saveAsTransaction(tx: Prisma.TransactionClient, receipt: ImportedReceipt) {
  const transaction = await createTransaction(receipt.userId, toTransactionInput(receipt), "EMAIL", tx);
  const confirmed = await tx.importedReceipt.update({
    where: { id: receipt.id },
    data: { status: "CONFIRMED", transactionId: transaction.id },
  });
  return { receipt: toReceiptResponse(confirmed), transaction };
}

// Confirms the given receipts, or every waiting receipt when there are no IDs.
// "left" is how many of them still wait, because they need a closer look.
export async function confirmReceipts(userId: string, ids?: string[]) {
  const where = { userId, id: ids && { in: ids }, status: "PENDING_REVIEW" as const };
  const receipts = await db.importedReceipt.findMany({ where, select: { id: true } });
  let confirmed = 0;
  for (const { id } of receipts) {
    if (await confirmIfClear(userId, id)) confirmed++;
  }
  return { confirmed, left: receipts.length - confirmed };
}

// For the daily job. Counts from the import, not from the email: the first sync finds emails
// of 90 days, and you must get the time to review those too.
export async function confirmOldReceipts() {
  const receipts = await db.importedReceipt.findMany({
    where: { status: "PENDING_REVIEW", createdAt: { lte: new Date(Date.now() - REVIEW_TIME_MS) } },
    select: { id: true, userId: true },
    orderBy: { createdAt: "asc" },
  });
  let confirmed = 0;
  for (const { id, userId } of receipts) {
    try {
      if (await confirmIfClear(userId, id)) confirmed++;
    } catch (error) {
      // One bad receipt must not stop the others. Log only IDs, never the content.
      console.error("Could not confirm receipt:", id, error instanceof Error ? error.name : "");
    }
  }
  return confirmed;
}

// Used when nobody looks at each receipt. Returns false, and leaves the receipt waiting, when
// details are missing or when the same purchase may already be saved.
async function confirmIfClear(userId: string, id: string) {
  try {
    return await db.$transaction(async (tx) => {
      const receipt = await lockPendingReceipt(tx, userId, id);
      if (receipt.flags.includes("POSSIBLE_DUPLICATE")) return false;

      // Check again: you may have added the purchase by hand after the import.
      const duplicate = await findDuplicate(tx, receipt);
      if (duplicate.duplicateTransactionId) {
        const flags = [...receipt.flags, "POSSIBLE_DUPLICATE"];
        await tx.importedReceipt.update({ where: { id }, data: { ...duplicate, flags } });
        return false;
      }
      await saveAsTransaction(tx, receipt);
      return true;
    });
  } catch (error) {
    // ZodError: details are missing. AppError: reviewed somewhere else at the same moment.
    if (error instanceof ZodError || error instanceof AppError) return false;
    throw error;
  }
}

export async function rejectReceipt(userId: string, id: string) {
  return db.$transaction(async (tx) => {
    await lockPendingReceipt(tx, userId, id);
    return toReceiptResponse(
      await tx.importedReceipt.update({ where: { id }, data: { status: "REJECTED" } }),
    );
  });
}

export async function undoReject(userId: string, id: string) {
  // The status is in the search, so a receipt that is confirmed can never become open again.
  const [receipt] = await db.importedReceipt.updateManyAndReturn({
    where: { id, userId, status: "REJECTED" },
    data: { status: "PENDING_REVIEW" },
  });
  if (receipt) return toReceiptResponse(receipt);
  const { status } = await getReceipt(userId, id); // 404 when it does not exist
  throw new AppError(409, `This receipt is ${status}, not REJECTED`);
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
    paymentMethod: findPaymentSource(receipt.paymentMethod, receipt.sender),
  });
}

function withoutUndefined<T extends object>(value: T) {
  return Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined)) as {
    [Key in keyof T]?: Exclude<T[Key], undefined>;
  };
}

function toReceiptResponse(receipt: ImportedReceipt) {
  const { userId, foundMerchant, amount, date, ...rest } = receipt;
  return {
    ...rest,
    amount: amount?.toNumber() ?? null,
    date: date?.toISOString().slice(0, 10) ?? null,
  };
}
