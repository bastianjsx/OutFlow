import { db } from "../config/db.js";
import { Category } from "../generated/prisma/enums.js";
import { NOT_SPENDING, toTransactionResponse } from "./transactionService.js";

const MONTHS_SHOWN = 6;

const SPENDING_CATEGORIES = Object.values(Category).filter((item) => !NOT_SPENDING.includes(item));

// "now" can be passed in, so tests can check any month.
export async function getSummary(userId: string, now = new Date()) {
  const { year, month } = currentMonthInJakarta(now);

  // First day of a month. Date.UTC handles year changes: month 0 becomes December last year.
  const firstDay = (monthNumber: number) => new Date(Date.UTC(year, monthNumber - 1, 1));
  const monthKey = (date: Date) => date.toISOString().slice(0, 7); // "2026-12"

  const [dailyTotals, recent] = await Promise.all([
    // The database adds up amounts per day and category. We combine them into months below.
    db.transaction.groupBy({
      by: ["date", "category"],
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

  // Oldest month first, this month last.
  const monthly = Array.from({ length: MONTHS_SHOWN }, (_, index) => {
    const key = monthKey(firstDay(month - MONTHS_SHOWN + 1 + index));
    return { month: key, total: total(spending.filter((row) => monthKey(row.date) === key)) };
  });

  return {
    thisMonth: total(thisMonthRows),
    lastMonth: monthly[MONTHS_SHOWN - 2].total,
    incomeThisMonth: total(
      dailyTotals.filter((row) => row.category === "INCOME" && isThisMonth(row)),
    ),
    byCategory: perCategory(thisMonthRows),
    byCategoryLastMonth: perCategory(lastMonthRows),
    monthly,
    recent: recent.map(toTransactionResponse),
  };
}

function currentMonthInJakarta(now: Date) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "numeric",
  }).formatToParts(now);
  const read = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  return { year: read("year"), month: read("month") };
}
