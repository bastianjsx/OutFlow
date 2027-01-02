import { db } from "../config/db.js";
import { Category } from "../generated/prisma/enums.js";
import { NOT_SPENDING, toTransactionResponse } from "./transactionService.js";

const MONTHS_SHOWN = 6;

const SPENDING_CATEGORIES = Object.values(Category).filter((item) => !NOT_SPENDING.includes(item));

// "now" can be passed in, so tests can check any month.
// "chosenMonth" is for example "2026-11". Without it you get the month of "now".
export async function getSummary(userId: string, now = new Date(), chosenMonth?: string) {
  const today = todayInJakarta(now);
  const [year, month] = chosenMonth ? chosenMonth.split("-").map(Number) : [today.year, today.month];
  // Another month is complete, so compare it with the whole month before it.
  const day = year === today.year && month === today.month ? today.day : 31;

  // First day of a month. Date.UTC handles year changes: month 0 becomes December last year.
  const firstDay = (monthNumber: number) => new Date(Date.UTC(year, monthNumber - 1, 1));
  const monthKey = (date: Date) => date.toISOString().slice(0, 7); // "2026-12"

  const [dailyTotals, recent, oldest] = await Promise.all([
    // The database adds up amounts per day, category and payment source. We combine them below.
    db.transaction.groupBy({
      by: ["date", "category", "paymentMethod"],
      where: {
        userId,
        isExcluded: false,
        date: { gte: firstDay(month - MONTHS_SHOWN + 1), lt: firstDay(month + 1) },
      },
      _sum: { amount: true },
    }),
    db.transaction.findMany({
      where: { userId },
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      take: 5,
    }),
    db.transaction.findFirst({ where: { userId }, orderBy: { date: "asc" }, select: { date: true } }),
  ]);

  const total = (rows: typeof dailyTotals) =>
    rows.reduce((sum, row) => sum + (row._sum.amount ?? 0), 0);

  const isThisMonth = (row: (typeof dailyTotals)[number]) =>
    monthKey(row.date) === monthKey(firstDay(month));
  const spending = dailyTotals.filter((row) => !NOT_SPENDING.includes(row.category));
  const thisMonthRows = spending.filter(isThisMonth);
  const lastMonthRows = spending.filter(
    (row) => monthKey(row.date) === monthKey(firstDay(month - 1)),
  );
  const perCategory = (rows: typeof dailyTotals) =>
    SPENDING_CATEGORIES.map((category) => ({
      category,
      total: total(rows.filter((row) => row.category === category)),
    }));

  // "ovo" and "OVO" are the same source. It gets the spelling of its largest amount.
  const perPaymentMethod = new Map<string | undefined, { paymentMethod: string | null; total: number }>();
  for (const row of [...thisMonthRows].sort((a, b) => (b._sum.amount ?? 0) - (a._sum.amount ?? 0))) {
    const key = row.paymentMethod?.toLowerCase();
    const item = perPaymentMethod.get(key) ?? { paymentMethod: row.paymentMethod, total: 0 };
    item.total += row._sum.amount ?? 0;
    perPaymentMethod.set(key, item);
  }

  // Oldest month first, the chosen month last.
  const monthly = Array.from({ length: MONTHS_SHOWN }, (_, index) => {
    const key = monthKey(firstDay(month - MONTHS_SHOWN + 1 + index));
    return { month: key, total: total(spending.filter((row) => monthKey(row.date) === key)) };
  });

  return {
    thisMonth: total(thisMonthRows),
    lastMonth: monthly[MONTHS_SHOWN - 2].total,
    // Up to the same day, to compare a month that is not finished yet.
    lastMonthSoFar: total(lastMonthRows.filter((row) => row.date.getUTCDate() <= day)),
    incomeThisMonth: total(
      dailyTotals.filter((row) => row.category === "INCOME" && isThisMonth(row)),
    ),
    byCategory: perCategory(thisMonthRows),
    byCategoryLastMonth: perCategory(lastMonthRows),
    byPaymentMethod: [...perPaymentMethod.values()].sort((a, b) => b.total - a.total),
    monthly,
    firstMonth: oldest && monthKey(oldest.date),
    recent: recent.map(toTransactionResponse),
  };
}

function todayInJakarta(now: Date) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "numeric",
    day: "numeric",
  }).formatToParts(now);
  const read = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  return { year: read("year"), month: read("month"), day: read("day") };
}
