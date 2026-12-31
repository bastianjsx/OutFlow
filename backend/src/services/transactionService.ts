import { db } from "../config/db.js";
import type { Category, Prisma, Source, Transaction } from "../generated/prisma/client.js";
import { AppError } from "../middleware/errorHandler.js";

// Money that comes in or only moves is not spending. Steam is left out because the user wants that.
export const NOT_SPENDING: Category[] = ["INCOME", "TOP_UP", "TRANSFER", "STEAM"];

type TransactionInput = {
  merchant: string;
  description?: string | null;
  amount: number;
  date: string; // "YYYY-MM-DD"
  category: Category;
  isExcluded?: boolean; // true: keep it out of every total
  paymentMethod?: string | null; // where the money came from, such as "OVO"
};

type TransactionFilters = {
  category?: Category;
  from?: string;
  to?: string;
  search?: string;
  sortBy: "date" | "amount";
  order: "asc" | "desc";
  page: number;
  pageSize: number;
};

export async function listTransactions(userId: string, filters: TransactionFilters) {
  const { category, from, to, search, sortBy, order, page, pageSize } = filters;
  const where: Prisma.TransactionWhereInput = { userId, category };

  if (from || to) {
    where.date = { gte: from ? new Date(from) : undefined, lte: to ? new Date(to) : undefined };
  }
  if (search) {
    const contains = escapeLike(search);
    where.OR = [
      { merchant: { contains, mode: "insensitive" } },
      { description: { contains, mode: "insensitive" } },
      { paymentMethod: { contains, mode: "insensitive" } },
    ];
  }

  const [transactions, categories] = await Promise.all([
    db.transaction.findMany({
      where,
      // createdAt and id decide the order when two transactions have the same date or amount,
      // so no transaction is shown twice or skipped between pages.
      orderBy: [{ [sortBy]: order }, { createdAt: order }, { id: order }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    // Totals cover every matching transaction, not only this page.
    db.transaction.groupBy({
      by: ["category", "isExcluded"],
      where,
      _sum: { amount: true },
      _max: { amount: true },
      _count: true,
    }),
  ]);

  const counted = categories.filter((row) => !row.isExcluded);
  const spending = counted.filter((row) => !NOT_SPENDING.includes(row.category));
  const income = counted.filter((row) => row.category === "INCOME");
  const sum = (rows: typeof categories) =>
    rows.reduce((total, row) => total + (row._sum.amount ?? 0), 0);

  return {
    items: transactions.map(toTransactionResponse),
    page,
    pageSize,
    total: categories.reduce((count, row) => count + row._count, 0),
    totals: {
      spending: sum(spending),
      income: sum(income),
      largestSpending: Math.max(0, ...spending.map((row) => row._max.amount ?? 0)),
    },
  };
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
