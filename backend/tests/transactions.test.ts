import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { db } from "../src/config/db.js";
import { removeOldDeleted } from "../src/services/undoDelete.js";
import { api, createUser } from "./helpers.js";

const coffee = {
  merchant: "Kopi Kenangan",
  amount: 25000,
  date: "2026-12-30",
  category: "FOOD_BEVERAGE",
};

describe("create, read, update, delete", () => {
  it("works from start to end", async () => {
    const { auth } = await createUser();

    const created = await api.post("/api/transactions").set(auth).send(coffee);
    expect(created.status).toBe(201);
    expect(created.body.data).toMatchObject({ ...coffee, description: null, source: "MANUAL" });
    expect(created.body.data).not.toHaveProperty("userId");
    const path = `/api/transactions/${created.body.data.id}`;

    const read = await api.get(path).set(auth);
    expect(read.status).toBe(200);
    expect(read.body.data).toEqual(created.body.data);

    const updated = await api.patch(path).set(auth).send({ amount: 30000, date: "2026-12-29" });
    expect(updated.status).toBe(200);
    expect(updated.body.data).toMatchObject({ ...coffee, amount: 30000, date: "2026-12-29" });

    const deleted = await api.delete(path).set(auth);
    expect(deleted.status).toBe(204);
    expect((await api.get(path).set(auth)).status).toBe(404);
    expect((await api.patch(path).set(auth).send({ amount: 1 })).status).toBe(404);
    expect((await api.delete(path).set(auth)).status).toBe(404);
  });

  it("PATCH keeps the description unless it is sent, and can clear it", async () => {
    const { auth } = await createUser();
    const { body } = await api
      .post("/api/transactions")
      .set(auth)
      .send({ ...coffee, description: "Latte" });
    const path = `/api/transactions/${body.data.id}`;

    const other = await api.patch(path).set(auth).send({ amount: 1 });
    expect(other.body.data.description).toBe("Latte");
    const cleared = await api.patch(path).set(auth).send({ description: "" });
    expect(cleared.body.data.description).toBeNull();
  });
});

it("User A cannot read, change, or delete User B's transactions", async () => {
  const a = await createUser();
  const b = await createUser();
  const { body } = await api.post("/api/transactions").set(b.auth).send(coffee);
  const path = `/api/transactions/${body.data.id}`;

  expect((await api.get(path).set(a.auth)).status).toBe(404);
  expect((await api.patch(path).set(a.auth).send({ amount: 1 })).status).toBe(404);
  expect((await api.delete(path).set(a.auth)).status).toBe(404);
  expect((await api.get("/api/transactions").set(a.auth)).body.data).toMatchObject({
    items: [],
    total: 0,
    totals: { spending: 0, income: 0, largestSpending: 0 },
  });
  expect((await api.get("/api/transactions?search=kopi").set(a.auth)).body.data).toMatchObject({
    items: [],
    total: 0,
    totals: { spending: 0, income: 0, largestSpending: 0 },
  });

  // B's transaction is still there and unchanged.
  expect((await api.get(path).set(b.auth)).body.data).toEqual(body.data);
});

it("a transaction can be kept out of the totals, and counted again", async () => {
  const { auth } = await createUser();
  await api.post("/api/transactions").set(auth).send(coffee).expect(201);
  const { body } = await api.post("/api/transactions").set(auth).send({ ...coffee, amount: 90000 }).expect(201);
  expect(body.data.isExcluded).toBe(false);
  const path = `/api/transactions/${body.data.id}`;
  const list = async () => (await api.get("/api/transactions").set(auth)).body.data;

  await api.patch(path).set(auth).send({ isExcluded: true }).expect(200);
  expect(await list()).toMatchObject({ total: 2, totals: { spending: 25000, largestSpending: 25000 } });
  // Another change keeps the choice.
  expect((await api.patch(path).set(auth).send({ amount: 80000 })).body.data.isExcluded).toBe(true);

  await api.patch(path).set(auth).send({ isExcluded: false }).expect(200);
  expect(await list()).toMatchObject({ total: 2, totals: { spending: 105000, largestSpending: 80000 } });
});

it("keeps where the money came from", async () => {
  const { auth } = await createUser();
  await api.post("/api/transactions").set(auth).send(coffee).expect(201);
  const { body } = await api.post("/api/transactions").set(auth).send({ ...coffee, paymentMethod: " OVO " }).expect(201);
  expect(body.data.paymentMethod).toBe("OVO");
  const path = `/api/transactions/${body.data.id}`;

  expect((await api.get("/api/transactions?search=ovo").set(auth)).body.data).toMatchObject({ total: 1 });
  // Another change keeps it.
  expect((await api.patch(path).set(auth).send({ amount: 80000 })).body.data.paymentMethod).toBe("OVO");
  expect((await api.patch(path).set(auth).send({ paymentMethod: "" })).body.data.paymentMethod).toBeNull();
});

it("undoes deleting", async () => {
  const { auth } = await createUser();
  const other = (await createUser()).auth;
  const { body } = await api.post("/api/transactions").set(auth).send({ ...coffee, paymentMethod: "OVO", isExcluded: true });
  const path = `/api/transactions/${body.data.id}`;
  await api.post(`${path}/restore`).set(auth).expect(404); // not deleted
  await api.delete(path).set(auth).expect(204);

  await api.post(`${path}/restore`).set(other).expect(404);
  await api.post(`${path}/restore`).expect(401);
  const both = await Promise.all([1, 2].map(() => api.post(`${path}/restore`).set(auth)));
  expect(both.map((res) => res.status).sort()).toEqual([200, 404]);
  const { updatedAt, ...same } = body.data;
  expect((await api.get(path).set(auth)).body.data).toMatchObject(same);

  // It works again after a second time, but not after a day.
  await api.delete(path).set(auth).expect(204);
  await db.deletedTransaction.update({ where: { id: body.data.id }, data: { deletedAt: new Date(Date.now() - 86_500_000) } });
  await removeOldDeleted();
  await api.post(`${path}/restore`).set(auth).expect(404);
});

it("adds up the spending of each day, also when the day continues on another page", async () => {
  const { auth } = await createUser();
  const add = (date: string, amount: number, more = {}) =>
    api.post("/api/transactions").set(auth).send({ ...coffee, date, amount, ...more }).expect(201);
  await add("2026-12-30", 1);
  await add("2026-12-30", 20);
  await add("2026-12-30", 300, { category: "TOP_UP" });
  await add("2026-12-30", 4000, { isExcluded: true });
  await add("2026-12-29", 50_000, { category: "INCOME" });
  const days = async (query: string) => (await api.get(`/api/transactions?${query}`).set(auth)).body.data.days;
  expect(await days("")).toEqual([{ date: "2026-12-30", spending: 21 }, { date: "2026-12-29", spending: 0 }]);
  expect(await days("pageSize=1")).toEqual([{ date: "2026-12-30", spending: 21 }]);
  expect(await days("sortBy=amount")).toEqual([]);
  expect(await days("search=nothing")).toEqual([]);
});

it("filters by payment source and exports every match", async () => {
  const { auth } = await createUser();
  const other = (await createUser()).auth;
  const add = (paymentMethod: string | null, amount: number, who = auth) =>
    api.post("/api/transactions").set(who).send({ ...coffee, paymentMethod, amount }).expect(201);
  await add("OVO", 1);
  await add("OVO", 2);
  await add("ovo", 3);
  await add("100%", 4);
  await add("1000", 5);
  await add(null, 6);
  await add("DANA", 7, other);
  const get = async (path: string) => (await api.get(`/api/transactions${path}`).set(auth).expect(200)).body.data;
  const amounts = (items: { amount: number }[]) => items.map((item) => item.amount);

  expect(await get("/payment-methods")).toEqual(["100%", "1000", "OVO"]);
  expect(await get("?paymentMethod=OVO&pageSize=1")).toMatchObject({ total: 3, totals: { spending: 6 } });
  expect(amounts((await get("?paymentMethod=100%25")).items)).toEqual([4]);
  expect(amounts((await get("?withoutPaymentMethod=true")).items)).toEqual([6]);

  expect(amounts(await get("/export?sortBy=amount&order=asc"))).toEqual([1, 2, 3, 4, 5, 6]);
  expect(amounts(await get("/export?paymentMethod=ovo&sortBy=amount"))).toEqual([3, 2, 1]);
  await api.get("/api/transactions/export?page=1").set(auth).expect(400);
  await api.get("/api/transactions/export?from=2026-12-02&to=2026-12-01").set(auth).expect(400);
  await api.get("/api/transactions/export").expect(401);
  await api.get("/api/transactions/payment-methods").expect(401);
});

describe("bad input returns 400", () => {
  const badBodies: [string, object][] = [
    ["empty body", {}],
    ["empty merchant", { ...coffee, merchant: "   " }],
    ["null character", { ...coffee, merchant: "a\0b" }],
    ["zero amount", { ...coffee, amount: 0 }],
    ["negative amount", { ...coffee, amount: -5 }],
    ["decimal amount", { ...coffee, amount: 10.5 }],
    ["text amount", { ...coffee, amount: "25000" }],
    ["too large amount", { ...coffee, amount: 2_147_483_648 }],
    ["date that does not exist", { ...coffee, date: "2026-02-30" }],
    ["date with time", { ...coffee, date: "2026-12-30T10:00:00Z" }],
    ["year zero", { ...coffee, date: "0000-01-01" }],
    ["unknown category", { ...coffee, category: "FOOD" }],
    ["long payment method", { ...coffee, paymentMethod: "a".repeat(101) }],
    ["isExcluded as text", { ...coffee, isExcluded: "yes" }],
    ["source from client", { ...coffee, source: "EMAIL" }],
    ["userId from client", { ...coffee, userId: randomUUID() }],
  ];

  it.each(badBodies)("create and update: %s", async (_name, body) => {
    const { user, auth } = await createUser();
    const res = await api.post("/api/transactions").set(auth).send(body);
    expect(res.status).toBe(400);
    expect(res.body.error.details.length).toBeGreaterThan(0);
    expect(await db.transaction.count({ where: { userId: user.id } })).toBe(0);

    const patch = await api.patch(`/api/transactions/${randomUUID()}`).set(auth).send(body);
    expect(patch.status).toBe(400);
  });

  it.each([
    "category=FOOD",
    "from=yesterday",
    "to=2026-13-01",
    "from=2026-02-01&to=2026-01-01",
    "sortBy=merchant",
    "order=up",
    "unknown=1",
    "page=0",
    "pageSize=101",
  ])("list: ?%s", async (query) => {
    const { auth } = await createUser();
    expect((await api.get(`/api/transactions?${query}`).set(auth)).status).toBe(400);
  });
});

it("returns 404 for an ID that is not a UUID", async () => {
  const { auth } = await createUser();
  expect((await api.get("/api/transactions/abc%00").set(auth)).status).toBe(404);
});

describe("list filters and sorting", async () => {
  const { auth } = await createUser();
  const row = (merchant: string, amount: number, date: string, category: string, description?: string) =>
    api
      .post("/api/transactions")
      .set(auth)
      .send({ merchant, amount, date, category, description })
      .expect(201);

  await row("Gojek", 15000, "2026-01-01", "TRANSPORTATION");
  await row("Warung", 40000, "2026-01-15", "FOOD_BEVERAGE", "Lunch with GOJEK friends");
  await row("Kopi", 25000, "2026-01-31", "FOOD_BEVERAGE", "50% off");
  await row("Tokopedia", 90000, "2026-02-01", "SHOPPING");

  it.each([
    ["default: newest date first", "", ["Tokopedia", "Kopi", "Warung", "Gojek"]],
    ["category", "category=FOOD_BEVERAGE", ["Kopi", "Warung"]],
    ["from and to include both days", "from=2026-01-01&to=2026-01-31", ["Kopi", "Warung", "Gojek"]],
    ["only from", "from=2026-01-31", ["Tokopedia", "Kopi"]],
    ["only to", "to=2026-01-01", ["Gojek"]],
    ["category and date", "category=FOOD_BEVERAGE&to=2026-01-20", ["Warung"]],
    ["search in both fields, any case", "search=gOjEk", ["Warung", "Gojek"]],
    ["search treats % as text", "search=%25", ["Kopi"]],
    ["search treats _ as text", "search=_", []],
    ["sort by amount", "sortBy=amount&order=asc", ["Gojek", "Kopi", "Warung", "Tokopedia"]],
    ["sort by date, oldest first", "order=asc", ["Gojek", "Warung", "Kopi", "Tokopedia"]],
  ])("%s", async (_name, query, merchants) => {
    const res = await api.get(`/api/transactions?${query}`).set(auth);
    expect(res.status).toBe(200);
    expect(res.body.data.items.map((t: { merchant: string }) => t.merchant)).toEqual(merchants);
  });
});

it("shows pages, with totals for all matching transactions", async () => {
  const { auth } = await createUser();
  const add = (merchant: string, amount: number, category: string) =>
    api.post("/api/transactions").set(auth).send({ merchant, amount, date: "2026-05-01", category }).expect(201);
  // All on the same date, so the order between pages must still be fixed.
  for (const [index, amount] of [100, 200, 300].entries()) await add(`Shop ${index}`, amount, "SHOPPING");
  await add("Salary", 5000, "INCOME");
  await add("GoPay", 700, "TOP_UP");

  const get = async (query: string) => (await api.get(`/api/transactions?${query}`).set(auth)).body.data;
  const pages = [await get("pageSize=2"), await get("pageSize=2&page=2"), await get("pageSize=2&page=3")];
  const ids = pages.flatMap((page) => page.items.map((item: { id: string }) => item.id));
  expect(new Set(ids).size).toBe(5);
  for (const page of pages) {
    expect(page.total).toBe(5);
    expect(page.totals).toEqual({ spending: 600, income: 5000, largestSpending: 300 });
  }
  expect(await get("category=SHOPPING&pageSize=1")).toMatchObject({ total: 3, totals: { spending: 600, income: 0 } });
  expect((await get("page=9")).items).toEqual([]);
});
