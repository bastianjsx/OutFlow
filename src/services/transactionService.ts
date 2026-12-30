import { db } from "../config/db.js";
import type { Category, Prisma, Source, Transaction } from "../generated/prisma/client.js";
import { AppError } from "../middleware/errorHandler.js";

export type TransactionInput = {
  merchant: string;
  description?: string | null;
  amount: number;
  date: string; // "YYYY-MM-DD"
  category: Category;
};

export type TransactionFilters = {
  category?: Category;
  from?: string;
  to?: string;
  search?: string;
  sortBy: "date" | "amount";
  order: "asc" | "desc";
};

export async function listTransactions(userId: string, filters: TransactionFilters) {
  const { category, from, to, search, sortBy, order } = filters;
  const where: Prisma.TransactionWhereInput = { userId, category };

  if (from || to) {
    where.date = { gte: from ? new Date(from) : undefined, lte: to ? new Date(to) : undefined };
  }
  if (search) {
    const contains = escapeLike(search);
    where.OR = [
      { merchant: { contains, mode: "insensitive" } },
      { description: { contains, mode: "insensitive" } },
    ];
  }

  const transactions = await db.transaction.findMany({
    where,
    // createdAt decides the order when two transactions have the same date or amount.
    orderBy: [{ [sortBy]: order }, { createdAt: order }],
  });
  return transactions.map(toTransactionResponse);
}

export async function getTransaction(userId: string, id: string) {
  const transaction = await db.transaction.findFirst({ where: { id, userId } });
  if (!transaction) throw new AppError(404, "Transaction not found");
  return toTransactionResponse(transaction);
}

// The API always saves MANUAL. Other parts of the app can pass a different source later.
export async function createTransaction(
  userId: string,
  input: TransactionInput,
  source: Source = "MANUAL",
  client: Prisma.TransactionClient = db, // pass one to join a database transaction
) {
  const transaction = await client.transaction.create({
    data: { ...input, date: new Date(input.date), userId, source },
  });
  return toTransactionResponse(transaction);
}

export async function updateTransaction(
  userId: string,
  id: string,
  input: Partial<TransactionInput>,
) {
  // Filters by id AND userId, so it can never change another user's transaction.
  const [transaction] = await db.transaction.updateManyAndReturn({
    where: { id, userId },
    data: { ...input, date: input.date ? new Date(input.date) : undefined },
  });
  if (!transaction) throw new AppError(404, "Transaction not found");
  return toTransactionResponse(transaction);
}

export async function deleteTransaction(userId: string, id: string) {
  const { count } = await db.transaction.deleteMany({ where: { id, userId } });
  if (count === 0) throw new AppError(404, "Transaction not found");
}

// In SQL searches % and _ mean "anything", so escape them to search for the real characters.
export function escapeLike(value: string) {
  return value.replace(/[\\%_]/g, "\\$&");
}

export function toTransactionResponse(transaction: Transaction) {
  const { userId, date, ...rest } = transaction;
  return { ...rest, date: date.toISOString().slice(0, 10) };
}
