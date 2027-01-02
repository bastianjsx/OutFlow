import { expect, it } from "vitest";
import type { Category } from "../src/generated/prisma/client.js";
import { getSummary } from "../src/services/summaryService.js";
import { createTransaction } from "../src/services/transactionService.js";
import { api, createUser } from "./helpers.js";

const add = (userId: string, date: string, amount: number, category: Category = "OTHER") =>
  createTransaction(userId, { merchant: `Shop ${date}`, amount, date, category });

const noon = (date: string) => new Date(`${date}T12:00:00+07:00`);

it("has correct totals when this month is January", async () => {
  const { user } = await createUser();
  const { user: other } = await createUser();
  await add(other.id, "2027-01-10", 999);

  await add(user.id, "2026-07-31", 5000); // older than 6 months
  await add(user.id, "2026-08-01", 100);
  await add(user.id, "2026-12-01", 200);
  await add(user.id, "2026-12-31", 300);
  await add(user.id, "2027-01-01", 1000, "FOOD_BEVERAGE");
  await add(user.id, "2027-01-31", 2000, "FOOD_BEVERAGE");
  await add(user.id, "2027-01-31", 4000, "TRAVEL");
  await add(user.id, "2027-02-01", 7000); // next month

  const summary = await getSummary(user.id, noon("2027-01-15"));

  expect(summary.thisMonth).toBe(7000);
  expect(summary.lastMonth).toBe(500);
  expect(summary.monthly).toEqual([
    { month: "2026-08", total: 100 },
    { month: "2026-09", total: 0 },
    { month: "2026-10", total: 0 },
    { month: "2026-11", total: 0 },
    { month: "2026-12", total: 500 },
    { month: "2027-01", total: 7000 },
  ]);
  expect(summary.byCategory).toHaveLength(11);
  expect(summary.byCategory).toContainEqual({ category: "FOOD_BEVERAGE", total: 3000 });
  expect(summary.byCategory).toContainEqual({ category: "TRAVEL", total: 4000 });
  expect(summary.byCategory).toContainEqual({ category: "OTHER", total: 0 });
  expect(summary.byCategoryLastMonth).toHaveLength(11);
  expect(summary.byCategoryLastMonth).toContainEqual({ category: "OTHER", total: 500 });
  expect(summary.recent.map((t) => t.amount)).toEqual([7000, 4000, 2000, 1000, 300]);
});

it("compares with the same days of last month", async () => {
  const { user } = await createUser();
  await add(user.id, "2026-11-01", 1);
  await add(user.id, "2026-11-15", 20);
  await add(user.id, "2026-11-16", 300);
  await add(user.id, "2026-11-30", 4000);
  expect(await getSummary(user.id, noon("2026-12-15"))).toMatchObject({ lastMonth: 4321, lastMonthSoFar: 21 });
  expect((await getSummary(user.id, noon("2026-12-31"))).lastMonthSoFar).toBe(4321);
});

it("shows another month, compared with the whole month before it", async () => {
  const { user, auth } = await createUser();
  await add(user.id, "2026-10-31", 10);
  await add(user.id, "2026-11-30", 200, "TRAVEL");
  await add(user.id, "2026-12-15", 3000);

  const summary = await getSummary(user.id, noon("2026-12-15"), "2026-11");
  expect(summary).toMatchObject({ thisMonth: 200, lastMonth: 10, lastMonthSoFar: 10, firstMonth: "2026-10" });
  expect(summary.monthly.map((item) => item.month)).toEqual([
    "2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11",
  ]);
  expect(summary.byCategory).toContainEqual({ category: "TRAVEL", total: 200 });
  expect(summary.byPaymentMethod).toEqual([{ paymentMethod: null, total: 200 }]);

  const res = await api.get("/api/summary?month=2026-10").set(auth);
  expect(res.body.data.thisMonth).toBe(10);
  for (const query of ["month=2026-13", "month=nov", "month=", "year=2026"]) {
    expect((await api.get(`/api/summary?${query}`).set(auth)).status).toBe(400);
  }
});

it("leaves out transactions the user does not want to count", async () => {
  const { user } = await createUser();
  await add(user.id, "2026-12-01", 100, "SHOPPING");
  const input = { merchant: "Shop", date: "2026-12-02", isExcluded: true };
  await createTransaction(user.id, { ...input, amount: 900, category: "SHOPPING" });
  await createTransaction(user.id, { ...input, amount: 5000, category: "INCOME" });

  const summary = await getSummary(user.id, noon("2026-12-15"));
  expect(summary).toMatchObject({ thisMonth: 100, incomeThisMonth: 0 });
  expect(summary.byCategory).toContainEqual({ category: "SHOPPING", total: 100 });
  expect(summary.recent).toHaveLength(3); // still in the lists
});

it("leaves income, top-ups, transfers and Steam out of spending", async () => {
  const { user } = await createUser();
  await add(user.id, "2026-12-01", 100, "SHOPPING");
  await add(user.id, "2026-12-02", 5000, "INCOME");
  await add(user.id, "2026-12-03", 300, "TOP_UP");
  await add(user.id, "2026-12-04", 400, "TRANSFER");
  await add(user.id, "2026-12-05", 700, "STEAM");
  await add(user.id, "2026-11-04", 9000, "INCOME");

  const summary = await getSummary(user.id, noon("2026-12-15"));
  expect(summary).toMatchObject({ thisMonth: 100, lastMonth: 0, incomeThisMonth: 5000 });
  expect(summary.monthly.at(-1)).toEqual({ month: "2026-12", total: 100 });
  expect(summary.byCategory.reduce((sum, item) => sum + item.total, 0)).toBe(100);
  expect(summary.recent).toHaveLength(5);
});

it("adds up spending per payment source", async () => {
  const { user } = await createUser();
  const pay = (amount: number, paymentMethod: string | null, category: Category = "OTHER", date = "2026-12-05") =>
    createTransaction(user.id, { merchant: "Shop", amount, date, category, paymentMethod });
  await pay(100, "BCA");
  await pay(300, "OVO");
  await pay(50, "ovo", "TRAVEL");
  await pay(20, null);
  await pay(9000, "BCA", "TOP_UP");
  await pay(9000, "BCA", "OTHER", "2026-11-05");

  const summary = await getSummary(user.id, noon("2026-12-15"));
  expect(summary.byPaymentMethod).toEqual([
    { paymentMethod: "OVO", total: 350 },
    { paymentMethod: "BCA", total: 100 },
    { paymentMethod: null, total: 20 },
  ]);
  expect(summary.thisMonth).toBe(470);
});

it("uses Jakarta time to decide the month", async () => {
  const { user } = await createUser();
  await add(user.id, "2026-12-31", 1);
  await add(user.id, "2027-01-01", 2);

  // Midnight in Jakarta is 17:00 UTC on the day before.
  expect((await getSummary(user.id, new Date("2026-12-31T16:59:59Z"))).thisMonth).toBe(1);
  expect((await getSummary(user.id, new Date("2026-12-31T17:00:00Z"))).thisMonth).toBe(2);
});

it("adds up totals larger than one transaction can be", async () => {
  const { user } = await createUser();
  await add(user.id, "2026-12-01", 2_147_483_647);
  await add(user.id, "2026-12-01", 2_147_483_647);
  expect((await getSummary(user.id, noon("2026-12-15"))).thisMonth).toBe(4_294_967_294);
});

it("the endpoint returns zeros for a new user", async () => {
  const { auth } = await createUser();
  const res = await api.get("/api/summary").set(auth);
  expect(res.status).toBe(200);
  expect(res.body.data).toMatchObject({ thisMonth: 0, lastMonth: 0, recent: [], firstMonth: null });
  expect(res.body.data.monthly).toHaveLength(6);
});
