import { db } from "../config/db.js";
import type { Prisma, Transaction } from "../generated/prisma/client.js";
import { AppError } from "../middleware/errorHandler.js";

const KEEP_MS = 86_400_000; // one day, much longer than the "Undo" button is visible

// The transaction as JSON, and the receipts that pointed to it.
type Saved = Omit<Transaction, "date" | "createdAt" | "updatedAt"> & {
  date: string;
  createdAt: string;
  receiptId: string | null;
  duplicateIds: string[];
};

// Call this before deleting, because deleting also removes the links from the receipts.
export async function keepForUndo(tx: Prisma.TransactionClient, transaction: Transaction) {
  const { id, userId } = transaction;
  const [receipt, duplicates] = [
    await tx.importedReceipt.findUnique({ where: { transactionId: id }, select: { id: true } }),
    await tx.importedReceipt.findMany({ where: { duplicateTransactionId: id }, select: { id: true } }),
  ];
  const data: Saved = {
    ...transaction,
    date: transaction.date.toISOString(),
    createdAt: transaction.createdAt.toISOString(),
    receiptId: receipt?.id ?? null,
    duplicateIds: duplicates.map((item) => item.id),
  };
  await tx.deletedTransaction.create({ data: { id, userId, data } });
}

export async function restoreTransaction(userId: string, id: string) {
  return db.$transaction(async (tx) => {
    const kept = await tx.deletedTransaction.findFirst({ where: { id, userId } });
    // Of two requests at the same moment, only one can remove the row and continue.
    const { count } = await tx.deletedTransaction.deleteMany({ where: { id, userId } });
    if (!kept || count === 0) throw new AppError(404, "This transaction cannot be restored any more");

    const { receiptId, duplicateIds, ...data } = kept.data as unknown as Saved;
    const transaction = await tx.transaction.create({ data: { ...data, updatedAt: new Date() } });
    // SQL, because Prisma would also change "updatedAt". That marks a receipt as edited by the user.
    await tx.$executeRaw`UPDATE "ImportedReceipt" SET "transactionId" = ${id}
      WHERE id = ${receiptId} AND "userId" = ${userId} AND "transactionId" IS NULL`;
    await tx.$executeRaw`UPDATE "ImportedReceipt" SET "duplicateTransactionId" = ${id}
      WHERE id = ANY(${duplicateIds}) AND "userId" = ${userId} AND "duplicateTransactionId" IS NULL`;
    return transaction;
  });
}

// Deleted must really mean deleted, so nothing stays longer than needed.
export async function removeOldDeleted() {
  await db.deletedTransaction.deleteMany({ where: { deletedAt: { lt: new Date(Date.now() - KEEP_MS) } } });
}
