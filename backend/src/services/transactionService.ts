import { db } from "../config/db.js";
import type { Category, Prisma, Source, Transaction } from "../generated/prisma/client.js";
import { AppError } from "../middleware/errorHandler.js";
import { rememberChoice } from "./gmail/categoryChoices.js";
import { keepForUndo, removeOldDeleted } from "./undoDelete.js";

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
  paymentMethod?: string;
  withoutPaymentMethod?: "true";
  from?: string;
  to?: string;
  search?: string;
  sortBy: "date" | "amount";
  order: "asc" | "desc";
};

function toWhere(userId: string, filters: TransactionFilters) {
  const { category, paymentMethod, withoutPaymentMethod, from, to, search } = filters;
  const where: Prisma.TransactionWhereInput = { userId, category };

  if (withoutPaymentMethod) where.paymentMethod = null;
  else if (paymentMethod) {
    where.paymentMethod = { equals: escapeLike(paymentMethod), mode: "insensitive" };
  }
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
  return where;
}

// createdAt and id decide the order when two transactions have the same date or amount,
// so no transaction is shown twice or skipped between pages.
const toOrderBy = ({ sortBy, order }: TransactionFilters) => [
  { [sortBy]: order },
  { createdAt: order },
  { id: order },
];

export async function listTransactions(
  userId: string,
  filters: TransactionFilters & { page: number; pageSize: number },
) {
  const { page, pageSize } = filters;
  const where = toWhere(userId, filters);

  const pageOfTransactions = db.transaction
    .findMany({
      where,
      orderBy: toOrderBy(filters),
      skip: (page - 1) * pageSize,
      take: pageSize,
    })
    .then(async (items) => ({
      items,
      days: filters.sortBy === "date" ? await sumDays(where, items) : [],
    }));

  const [{ items, days }, categories] = await Promise.all([
    pageOfTransactions,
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
    items: items.map(toTransactionResponse),
    days,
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

// Spending on each day of this page. A day can continue on the next page, so the database adds
// it up instead of counting only the transactions you see.
async function sumDays(where: Prisma.TransactionWhereInput, items: Transaction[]) {
  const dates = [...new Map(items.map(({ date }) => [date.getTime(), date])).values()];
  const rows = await db.transaction.groupBy({
    by: ["date"],
    where: { AND: [where, { date: { in: dates }, isExcluded: false, category: { notIn: NOT_SPENDING } }] },
    _sum: { amount: true },
  });
  const totals = new Map(rows.map((row) => [row.date.getTime(), row._sum.amount ?? 0]));
  return dates.map((date) => ({
    date: date.toISOString().slice(0, 10),
    spending: totals.get(date.getTime()) ?? 0,
  }));
}

// Every matching transaction at once, for a file.
export async function exportTransactions(userId: string, filters: TransactionFilters) {
  const transactions = await db.transaction.findMany({
    where: toWhere(userId, filters),
    orderBy: toOrderBy(filters),
  });
  return transactions.map(toTransactionResponse);
}

// The names this user has, for the filter. "ovo" and "OVO" are one name: the most used spelling.
export async function listPaymentMethods(userId: string) {
  const rows = await db.transaction.groupBy({
    by: ["paymentMethod"],
    where: { userId, paymentMethod: { not: null } },
    _count: true,
  });
  const names = new Map<string, string>();
  for (const { paymentMethod } of rows.sort((a, b) => b._count - a._count)) {
    const key = paymentMethod?.toLowerCase();
    if (key && paymentMethod && !names.has(key)) names.set(key, paymentMethod);
  }
  return [...names.values()].sort((a, b) => a.localeCompare(b));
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
  return db.$transaction(async (tx) => {
    const old = await tx.transaction.findFirst({ where: { id, userId }, include: { importedReceipt: true } });
    // Filters by id AND userId, so it can never change another user's transaction.
    const [transaction] = await tx.transaction.updateManyAndReturn({
      where: { id, userId },
      data: { ...input, date: input.date ? new Date(input.date) : undefined },
    });
    if (!transaction) throw new AppError(404, "Transaction not found");
    // Only for transactions from an email: later emails of this shop then get the same category.
    if (old?.importedReceipt && old.category !== transaction.category) {
      await rememberChoice(tx, old.importedReceipt, transaction.category);
    }
    return toTransactionResponse(transaction);
  });
}

export async function deleteTransaction(userId: string, id: string) {
  await db.$transaction(async (tx) => {
    // Lock the row, so of two requests at the same moment the second one gets 404.
    await tx.$queryRaw`SELECT id FROM "Transaction" WHERE id = ${id} AND "userId" = ${userId} FOR UPDATE`;
    const transaction = await tx.transaction.findFirst({ where: { id, userId } });
    if (!transaction) throw new AppError(404, "Transaction not found");
    await keepForUndo(tx, transaction);
    await tx.transaction.delete({ where: { id } });
  });
  await removeOldDeleted();
}

// In SQL searches % and _ mean "anything", so escape them to search for the real characters.
export function escapeLike(value: string) {
  return value.replace(/[\\%_]/g, "\\$&");
}

export function toTransactionResponse(transaction: Transaction) {
  const { userId, date, ...rest } = transaction;
  return { ...rest, date: date.toISOString().slice(0, 10) };
}
