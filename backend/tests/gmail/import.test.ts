import { randomUUID } from "node:crypto";
import type { gmail_v1 } from "@googleapis/gmail";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "../../src/config/db.js";
import { gmailConfig, RECEIPT_QUERY } from "../../src/config/gmail.js";
import { failInterruptedSyncs } from "../../src/services/gmail/syncService.js";
import { encryptToken } from "../../src/services/gmail/tokenCrypto.js";
import { api, createUser } from "../helpers.js";
import { apiError, email, reply, startFakeGoogle, type FakeGoogle } from "./fakeGoogle.js";
import { allRows, food, statementPdf, topUp, wrapped, type Row } from "./statementPdf.js";

let google: FakeGoogle;
const log = vi.spyOn(console, "error").mockImplementation(() => {});

beforeAll(async () => {
  google = await startFakeGoogle();
});
beforeEach(() => {
  Object.assign(google, { messages: [], pageSize: 100, requests: [], intercept: async () => undefined });
  gmailConfig.maxMessagesPerSync = 200;
});
afterAll(() => google.close());

async function connectedUser() {
  const { user, auth } = await createUser();
  await db.gmailConnection.create({
    data: { userId: user.id, email: "budi@gmail.com", encryptedRefreshToken: encryptToken("r", user.id) },
  });
  return { user, auth };
}
type Auth = Awaited<ReturnType<typeof createUser>>["auth"];

async function sync(auth: Auth, path = "/api/gmail/sync") {
  const started = await api.post(path).set(auth);
  expect(started.status).toBe(202);
  await vi.waitFor(
    async () => {
      const { body } = await api.get("/api/gmail/sync-status").set(auth);
      expect(body.data.id).toBe(started.body.data.id);
      expect(body.data.status).not.toBe("RUNNING");
    },
    { timeout: 8000, interval: 20 },
  );
  return (await api.get("/api/gmail/sync-status").set(auth)).body.data;
}
const list = async (auth: Auth, query = "") =>
  (await api.get(`/api/gmail/receipts${query}`).set(auth)).body.data;
const lastSyncedAt = async (auth: Auth) => (await api.get("/api/gmail/status").set(auth)).body.data.lastSyncedAt;

const coffee = (id: string = randomUUID()) =>
  email({
    id,
    subject: "Your Starbucks Receipt",
    text: `Merchant: Starbucks\nDate: December 30, 2026\nItem: Iced Americano\nTotal: IDR 35,000`,
  });
const receipt = (id: string, subject: string, text: string) => email({ id, subject, text });

describe("sync", () => {
  it("imports receipts, hides non-purchases and adds nothing the second time", async () => {
    const { auth } = await connectedUser();
    google.messages = [
      coffee("m1"),
      receipt("m2", "Refund receipt from Amazon", "Total: USD 5.00"),
      { id: "m3", internalDate: "1798600000000" }, // broken: has no content
      receipt("m4", "Receipt from Udemy", "Date: 2026-12-01\nTotal: USD 10.00"),
    ];
    google.pageSize = 2;

    const first = await sync(auth);
    expect(first).toMatchObject({
      status: "COMPLETED", errorCode: null,
      foundCount: 4, importedCount: 2, skippedCount: 1, failedCount: 1,
    });
    expect(first.finishedAt).not.toBeNull();
    expect(await lastSyncedAt(auth)).toBe(first.startedAt);

    expect((await list(auth, "?status=PENDING_REVIEW")).total).toBe(2);
    expect((await list(auth)).total).toBe(3); // no SKIPPED
    expect((await list(auth, "?status=SKIPPED")).items[0].skipReason).toBe("REFUND");
    const [saved] = (await list(auth, "?status=PENDING_REVIEW")).items.filter(
      (item: { gmailMessageId: string }) => item.gmailMessageId === "m1",
    );
    expect(saved).toMatchObject({
      merchant: "Starbucks", description: "Iced Americano", amount: 35000, currency: "IDR",
      date: "2026-12-30", category: "FOOD_BEVERAGE", flags: [], status: "PENDING_REVIEW",
    });
    expect(saved).not.toHaveProperty("userId");

    google.requests = [];
    expect(await sync(auth)).toMatchObject({ status: "COMPLETED", foundCount: 0, importedCount: 0 });
    expect(google.calls("/gmail/v1/users/me/messages/")).toHaveLength(0);
    expect((await list(auth)).total).toBe(3);
  });

  it("searches the last 90 days first, then from the last sync minus one day", async () => {
    const { auth } = await connectedUser();
    const afterValues = () =>
      google.calls("/gmail/v1/users/me/messages").map(({ query }) => Number(/after:(\d+)/.exec(query.get("q")!)![1]));
    const seconds = (date: string) => Math.floor(new Date(date).getTime() / 1000);
    const first = await sync(auth);
    await sync(auth);
    expect(afterValues()).toEqual([seconds(first.startedAt) - 90 * 86400, seconds(first.startedAt) - 86400]);
  });

  it("reads the limit, then continues with the rest in the next sync", async () => {
    const { auth } = await connectedUser();
    google.messages = Array.from({ length: 5 }, (_, i) => receipt(`x${i}`, `Receipt from Shop ${i}`, `Total: Rp ${i + 1}.000`));
    google.pageSize = 2;
    gmailConfig.maxMessagesPerSync = 3;

    expect(await sync(auth)).toMatchObject({ importedCount: 3, errorCode: "LIMIT_REACHED" });
    expect(await lastSyncedAt(auth)).toBeNull();
    expect(await sync(auth)).toMatchObject({ importedCount: 2, errorCode: null });
    expect(await lastSyncedAt(auth)).not.toBeNull();
    expect((await list(auth)).total).toBe(5);
  });

  it("does not miss an email after a temporary error", async () => {
    const { auth } = await connectedUser();
    google.messages = [coffee("ok1"), receipt("bad", "Receipt from A", "Total: Rp 1.000")];
    google.intercept = async (path) => (path.endsWith("/bad") ? reply(503) : undefined);
    expect(await sync(auth)).toMatchObject({ importedCount: 1, failedCount: 1, errorCode: "SOME_MESSAGES_NOT_READ" });
    expect(await lastSyncedAt(auth)).toBeNull();

    google.intercept = async () => undefined;
    expect(await sync(auth)).toMatchObject({ foundCount: 1, importedCount: 1, errorCode: null });
  });

  it("asks the user to reconnect after invalid_grant", async () => {
    const { auth } = await connectedUser();
    google.intercept = async (path) => (path === "/token" ? reply(400, { error: "invalid_grant" }) : undefined);
    expect(await sync(auth)).toMatchObject({ status: "FAILED", errorCode: "NEEDS_RECONNECT" });
    expect((await api.get("/api/gmail/status").set(auth)).body.data.status).toBe("NEEDS_RECONNECT");
    expect((await api.post("/api/gmail/sync").set(auth)).status).toBe(409);
  });

  it("allows one running sync, stops on disconnect, and recovers after a restart", async () => {
    const { user, auth } = await connectedUser();
    expect((await api.post("/api/gmail/sync").set((await createUser()).auth)).status).toBe(409); // not connected
    google.messages = [coffee("s1"), coffee("s2")];
    let release = () => {};
    const waiting = new Promise<void>((resolve) => (release = resolve));
    google.intercept = async (path) => {
      if (path.endsWith("/s1")) await waiting;
      return undefined;
    };

    const both = await Promise.all([
      api.post("/api/gmail/sync").set(auth),
      api.post("/api/gmail/sync").set(auth),
    ]);
    expect(both.map((res) => res.status).sort()).toEqual([202, 409]);

    await vi.waitFor(() => expect(google.calls("/gmail/v1/users/me/messages/s1")).toHaveLength(1));
    await api.delete("/api/gmail/disconnect").set(auth).expect(204);
    release();
    await vi.waitFor(async () =>
      expect((await api.get("/api/gmail/sync-status").set(auth)).body.data).toMatchObject({
        status: "FAILED", errorCode: "DISCONNECTED",
      }),
    );
    expect((await list(auth)).total).toBe(1); // receipts are kept

    const stuck = await db.gmailSync.create({ data: { userId: user.id } });
    await failInterruptedSyncs();
    expect(await db.gmailSync.findUnique({ where: { id: stuck.id } })).toMatchObject({
      status: "FAILED", errorCode: "SERVER_RESTARTED",
    });

    // On Vercel, only the age shows that a sync was interrupted.
    const status = async () => (await api.get("/api/gmail/sync-status").set(auth)).body.data;
    const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000);
    const { id } = await db.gmailSync.create({ data: { userId: user.id } });
    await db.gmailSync.update({ where: { id }, data: { startedAt: minutesAgo(5) } });
    await db.gmailSync.deleteMany({ where: { userId: user.id, id: { not: id } } });
    expect(await status()).toMatchObject({ id, status: "RUNNING" });
    await db.gmailSync.update({ where: { id }, data: { startedAt: minutesAgo(15) } });
    expect(await status()).toMatchObject({ id, status: "FAILED", errorCode: "SERVER_RESTARTED" });
  });

  it("never logs email content", async () => {
    const { auth } = await connectedUser();
    log.mockClear();
    google.messages = [{ ...coffee("private"), internalDate: "not a date" }];
    expect(await sync(auth)).toMatchObject({ failedCount: 1 });
    expect(log).toHaveBeenCalled();
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/Starbucks|Americano|budi/i);
  });
});

describe("read again", () => {
  type Item = { id: string; gmailMessageId: string; amount: number; flags: string[]; status: string };
  const shop = (n: number, total = `${n}.000`) =>
    receipt(`r${n}`, `Receipt from Shop ${n}`, `Date: 2026-12-10\nTotal: Rp ${total}`);
  const items = async (auth: Auth) => {
    const all: Item[] = (await list(auth, "?pageSize=100")).items;
    return Object.fromEntries(all.map((item) => [item.gmailMessageId, item]));
  };
  async function readAgain(auth: Auth) {
    await api.post("/api/gmail/receipts/read-again").set(auth).expect(202);
    let latest: { status: string } | undefined;
    await vi.waitFor(
      async () => {
        latest = (await api.get("/api/gmail/sync-status").set(auth)).body.data;
        expect(latest!.status).not.toBe("RUNNING");
      },
      { timeout: 8000, interval: 20 },
    );
    return latest;
  }
  // Makes receipts wrong, as if older rules had read them.
  const spoil = (userId: string) =>
    db.$executeRaw`UPDATE "ImportedReceipt" SET amount = 1, category = 'OTHER', "createdAt" = now() - interval '3 days', "updatedAt" = now() - interval '3 days' WHERE "userId" = ${userId}`;

  it("corrects waiting receipts, but not the ones you changed or reviewed", async () => {
    const { user, auth } = await connectedUser();
    google.messages = [shop(1), shop(2), shop(3), shop(4), shop(5)];
    await sync(auth);
    await spoil(user.id);
    const before = await items(auth);
    await api.patch(`/api/gmail/receipts/${before.r2.id}`).set(auth).send({ amount: 777 }).expect(200);
    await api.post(`/api/gmail/receipts/${before.r3.id}/reject`).set(auth).expect(200);
    const syncedAt = await lastSyncedAt(auth);
    google.messages = google.messages.filter((message) => message.id !== "r4"); // deleted in Gmail

    expect(await readAgain(auth)).toMatchObject({
      status: "COMPLETED", errorCode: null, foundCount: 3, importedCount: 2, failedCount: 1,
    });
    const after = await items(auth);
    expect(Object.values(after)).toHaveLength(5);
    expect([1, 2, 3, 4, 5].map((n) => after[`r${n}`].amount)).toEqual([1000, 777, 1, 1, 5000]);
    expect(after.r1).toMatchObject({ id: before.r1.id, status: "PENDING_REVIEW" });
    expect(after.r3.status).toBe("REJECTED");
    expect(await lastSyncedAt(auth)).toBe(syncedAt);
    // The 7 days to review start again.
    const saved = await db.importedReceipt.findUniqueOrThrow({ where: { id: before.r1.id } });
    expect(Date.now() - saved.createdAt.getTime()).toBeLessThan(60_000);
  });

  it("warns about only one of two similar receipts", async () => {
    const { user, auth } = await connectedUser();
    google.messages = [coffee("c1"), coffee("c2")];
    await sync(auth);
    await spoil(user.id);
    await readAgain(auth);
    const flags = Object.values(await items(auth)).map((item) => item.flags.length);
    expect(flags.sort()).toEqual([0, 1]);
  });

  it("continues with the rest the next time", async () => {
    const { user, auth } = await connectedUser();
    google.messages = [shop(1), shop(2), shop(3)];
    await sync(auth);
    await spoil(user.id);
    gmailConfig.maxMessagesPerSync = 2;
    expect(await readAgain(auth)).toMatchObject({ foundCount: 2, errorCode: "READ_AGAIN_LIMIT_REACHED" });
    expect(await readAgain(auth)).toMatchObject({ foundCount: 1, errorCode: null });
    expect(Object.values(await items(auth)).map((item) => item.amount).sort()).toEqual([1000, 2000, 3000]);
    // Everything was read, so the next time starts from the beginning.
    expect(await readAgain(auth)).toMatchObject({ foundCount: 2, errorCode: "READ_AGAIN_LIMIT_REACHED" });
  });

  it("corrects the category of confirmed receipts, but keeps your own choice", async () => {
    const { user, auth } = await connectedUser();
    const from = (id: string, name: string) => receipt(id, `Receipt from ${name}`, "Date: 2026-12-10\nTotal: Rp 5.000");
    google.messages = [
      from("mart", "Indomaret"), from("steam", "Steam"), from("other", "Lawson"), from("unknown", "Toko Contoh"),
      from("food", "Alfamart"), from("chosen", "Circle K"), from("shop", "Tokopedia"),
      from("clothes", "Uniqlo"), from("game", "Garena"),
    ];
    await sync(auth);
    // As if older rules had read them.
    const old = { mart: "SHOPPING", steam: "ENTERTAINMENT", food: "SHOPPING", chosen: "SHOPPING", shop: "SHOPPING", clothes: "SHOPPING", game: "ENTERTAINMENT" } as const;
    for (const [gmailMessageId, category] of Object.entries(old)) {
      await db.importedReceipt.updateMany({ where: { userId: user.id, gmailMessageId }, data: { category } });
    }
    await db.importedReceipt.updateMany({
      where: { userId: user.id, gmailMessageId: "other" }, data: { category: "OTHER", flags: ["UNCERTAIN_CATEGORY"] },
    });
    const saved = await items(auth);
    await api.patch(`/api/gmail/receipts/${saved.food.id}`).set(auth).send({ category: "FOOD_BEVERAGE" }).expect(200);
    await api.post("/api/gmail/receipts/confirm").set(auth).send({ all: true }).expect(200);
    const byShop = async () => {
      const all: { id: string; merchant: string; category: string; amount: number }[] =
        (await api.get("/api/transactions").set(auth)).body.data.items;
      return Object.fromEntries(all.map((item) => [item.merchant, item]));
    };
    const circleK = (await byShop())["Circle K"];
    await api.patch(`/api/transactions/${circleK.id}`).set(auth).send({ category: "TRAVEL" }).expect(200);
    await api.patch(`/api/transactions/${(await byShop()).Steam.id}`).set(auth).send({ amount: 7000, isExcluded: true });

    expect(await readAgain(auth)).toMatchObject({ status: "COMPLETED", errorCode: null, failedCount: 0 });
    const after = await byShop();
    expect(Object.fromEntries(Object.entries(after).map(([shop, item]) => [shop, item.category]))).toEqual({
      Indomaret: "GROCERIES", Steam: "STEAM", Lawson: "GROCERIES", "Toko Contoh": "OTHER",
      Alfamart: "FOOD_BEVERAGE", "Circle K": "TRAVEL", Tokopedia: "SHOPPING", Uniqlo: "LIFESTYLE", Garena: "ENTERTAINMENT",
    });
    expect(after.Steam).toMatchObject({ amount: 7000, isExcluded: true }); // only the category changes
    expect((await items(auth)).other).toMatchObject({ status: "CONFIRMED", flags: [] });
  });

  it("needs a connected Gmail", async () => {
    await api.post("/api/gmail/receipts/read-again").set((await createUser()).auth).expect(409);
    await api.post("/api/gmail/receipts/read-again").expect(401);
  });
});

describe("remembered categories", () => {
  const from = (id: string, shop: string, more = "") =>
    receipt(id, "Your receipt", `Merchant: ${shop}\nDate: 2026-12-10\nTotal: Rp ${id.length}.000\n${more}`);
  const byId = async (auth: Auth) => {
    const all: { id: string; gmailMessageId: string; category: string; flags: string[]; transactionId: string }[] =
      (await list(auth, "?pageSize=100")).items;
    return Object.fromEntries(all.map((item) => [item.gmailMessageId, item]));
  };
  async function importMore(auth: Auth, ...messages: FakeGoogle["messages"]) {
    google.messages = messages;
    await sync(auth);
    return byId(auth);
  }

  it("uses a corrected category for later receipts from the same shop", async () => {
    const { auth } = await connectedUser();
    const first = await importMore(auth, from("a", "Toko Makmur"));
    expect(first.a).toMatchObject({ category: "OTHER", foundCategory: "OTHER", flags: ["UNCERTAIN_CATEGORY"] });
    // The new name is only for you. The next email still says "Toko Makmur".
    await api.patch(`/api/gmail/receipts/${first.a.id}`).set(auth).send({ merchant: "Makmur", category: "GROCERIES" }).expect(200);

    const later = await importMore(auth, from("bb", "TOKO MAKMUR."), from("ccc", "Toko Lain"));
    expect(later.bb).toMatchObject({ category: "GROCERIES", foundCategory: "OTHER", flags: [] });
    expect(later.ccc.category).toBe("OTHER");

    // Nobody else gets it.
    const other = (await connectedUser()).auth;
    expect((await importMore(other, from("bb", "Toko Makmur"))).bb.category).toBe("OTHER");

    // Another choice replaces it, and the found category removes it.
    await api.patch(`/api/gmail/receipts/${later.bb.id}`).set(auth).send({ category: "SHOPPING" }).expect(200);
    const third = await importMore(auth, from("dddd", "Toko Makmur"));
    expect(third.dddd.category).toBe("SHOPPING");
    await api.patch(`/api/gmail/receipts/${third.dddd.id}`).set(auth).send({ category: "OTHER" }).expect(200);
    expect((await importMore(auth, from("eeeee", "Toko Makmur"))).eeeee.category).toBe("OTHER");
  });

  it("learns from transactions, but only when the category changes", async () => {
    const { auth } = await connectedUser();
    const { a } = await importMore(auth, from("a", "Toko Makmur"));
    const { body } = await api.post(`/api/gmail/receipts/${a.id}/confirm`).set(auth).expect(201);
    const path = `/api/transactions/${body.data.transaction.id}`;
    await api.patch(path).set(auth).send({ amount: 5, category: "OTHER" }).expect(200);
    expect((await importMore(auth, from("bb", "Toko Makmur"))).bb.flags).toEqual(["UNCERTAIN_CATEGORY"]);
    await api.patch(path).set(auth).send({ category: "GROCERIES" }).expect(200);
    expect((await importMore(auth, from("ccc", "Toko Makmur"))).ccc.category).toBe("GROCERIES");
  });

  it("keeps the other services of the same shop", async () => {
    const { auth } = await connectedUser();
    const ride = "Vehicle type: GrabBike", food = "Hope you enjoyed your food";
    const { a, bb } = await importMore(auth, from("a", "Grab", ride), from("bb", "Grab", food));
    expect([a.category, bb.category]).toEqual(["TRANSPORTATION", "FOOD_BEVERAGE"]);
    await api.patch(`/api/gmail/receipts/${a.id}`).set(auth).send({ category: "TRAVEL" }).expect(200);
    const later = await importMore(auth, from("ccc", "Grab", ride), from("dddd", "Grab", food));
    expect([later.ccc.category, later.dddd.category]).toEqual(["TRAVEL", "FOOD_BEVERAGE"]);
  });

  it("Read again uses it for receipts that wait or were confirmed without a category", async () => {
    const { auth } = await connectedUser();
    const messages = [from("a", "Toko Makmur"), from("bb", "Toko Makmur"), from("ccc", "Toko Makmur")];
    const { a, bb } = await importMore(auth, ...messages);
    await api.post(`/api/gmail/receipts/${bb.id}/confirm`).set(auth).expect(201);
    await api.patch(`/api/gmail/receipts/${a.id}`).set(auth).send({ category: "GROCERIES" }).expect(200);
    await api.post("/api/gmail/receipts/read-again").set(auth).expect(202);
    await vi.waitFor(async () => {
      const { body } = await api.get("/api/gmail/sync-status").set(auth);
      expect(body.data.status).toBe("COMPLETED");
    }, { timeout: 8000, interval: 20 });
    const after = await byId(auth);
    expect([after.bb.category, after.ccc.category]).toEqual(["GROCERIES", "GROCERIES"]);
    const saved = (await api.get(`/api/transactions/${after.bb.transactionId}`).set(auth)).body.data;
    expect(saved.category).toBe("GROCERIES");
  });
});

describe("review", () => {
  async function importOne(message = coffee()) {
    const { user, auth } = await connectedUser();
    google.messages = [message];
    await sync(auth);
    const [item] = (await list(auth)).items;
    return { user, auth, item, path: `/api/gmail/receipts/${item.id}` };
  }
  const summary = async (auth: Auth) => (await api.get("/api/summary").set(auth)).body.data;
  const transactions = async (auth: Auth) => (await api.get("/api/transactions").set(auth)).body.data.items;

  it("changes analytics only after confirming, and confirms only once", async () => {
    const { auth, path } = await importOne();
    const before = await summary(auth);
    expect(before.recent).toEqual([]);
    expect(await transactions(auth)).toEqual([]);

    const both = await Promise.all([api.post(`${path}/confirm`).set(auth), api.post(`${path}/confirm`).set(auth)]);
    expect(both.map((res) => res.status).sort()).toEqual([201, 409]);
    const { receipt: confirmed, transaction } = both.find((res) => res.status === 201)!.body.data;
    expect(confirmed).toMatchObject({ status: "CONFIRMED", transactionId: transaction.id });
    expect(await transactions(auth)).toEqual([transaction]);
    expect(transaction).toMatchObject({ merchant: "Starbucks", amount: 35000, date: "2026-12-30", source: "EMAIL" });
    expect((await summary(auth)).recent).toHaveLength(1);

    expect((await api.post(`${path}/confirm`).set(auth)).status).toBe(409);
    expect((await api.post(`${path}/reject`).set(auth)).status).toBe(409);
    expect((await api.patch(path).set(auth).send({ amount: 1 })).status).toBe(409);

    // Deleting the transaction keeps the receipt, and it is not imported again.
    await api.delete(`/api/transactions/${transaction.id}`).set(auth).expect(204);
    expect((await api.get(path).set(auth)).body.data).toMatchObject({ status: "CONFIRMED", transactionId: null });
    expect(await sync(auth)).toMatchObject({ foundCount: 0 });

    // Undo also brings back the link.
    await api.post(`/api/transactions/${transaction.id}/restore`).set(auth).expect(200);
    expect((await api.get(path).set(auth)).body.data.transactionId).toBe(transaction.id);
    expect((await transactions(auth))[0]).toMatchObject({ source: "EMAIL", merchant: "Starbucks" });
  });

  it("undoes rejecting, but never opens a confirmed receipt again", async () => {
    const { auth, path } = await importOne();
    await api.post(`${path}/undo-reject`).set(auth).expect(409);
    await api.post(`${path}/reject`).set(auth).expect(200);
    await api.post(`${path}/undo-reject`).set((await createUser()).auth).expect(404);
    expect((await api.post(`${path}/undo-reject`).set(auth).expect(200)).body.data.status).toBe("PENDING_REVIEW");
    await api.post(`${path}/confirm`).set(auth).expect(201);
    await api.post(`${path}/undo-reject`).set(auth).expect(409);
  });

  it("saves where the money came from", async () => {
    const { auth, path } = await importOne(
      receipt("p1", "Receipt from Toko Contoh", "Date: 2026-12-10\nTotal: Rp 5.000\nOVO Cash: Rp 5.000"),
    );
    const { body } = await api.post(`${path}/confirm`).set(auth).expect(201);
    expect(body.data.receipt.paymentMethod).toBe("OVO Cash"); // as in the email
    expect(body.data.transaction.paymentMethod).toBe("OVO");
  });

  it("needs missing fields before confirming, and solves flags", async () => {
    const { auth, path, item } = await importOne(receipt("t1", "Invoice from Toko Maju", "Tanggal: 28 Desember 2026"));
    expect(item.flags).toEqual(["MISSING_AMOUNT", "MISSING_CURRENCY", "UNCERTAIN_CATEGORY"]);
    const refused = await api.post(`${path}/confirm`).set(auth);
    expect(refused.status).toBe(400);
    expect(refused.body.error.details.map((d: { field: string }) => d.field)).toEqual(["amount", "currency"]);
    expect(await transactions(auth)).toEqual([]);

    const patched = await api.patch(path).set(auth).send({ amount: 50000, currency: "idr", category: "SHOPPING" });
    expect(patched.body.data).toMatchObject({ amount: 50000, currency: "IDR", flags: [] });
    expect((await api.post(`${path}/confirm`).set(auth)).status).toBe(201);
  });

  it("needs the rupiah amount for foreign currency and keeps the original", async () => {
    const { auth, path } = await importOne(receipt("u1", "Receipt from Udemy", "Date: 2026-12-01\nTotal: USD 35.50"));
    const refused = await api.post(`${path}/confirm`).set(auth);
    expect(refused.status).toBe(400);
    expect(refused.body.error.details[0].field).toBe("amountIdr");

    await api.patch(path).set(auth).send({ amountIdr: 575000 }).expect(200);
    const { body } = await api.post(`${path}/confirm`).set(auth).expect(201);
    expect(body.data.transaction.amount).toBe(575000);
    expect(body.data.receipt).toMatchObject({ amount: 35.5, currency: "USD", amountIdr: 575000 });
  });

  it("refuses rupiah amounts that a transaction cannot hold", async () => {
    const { auth, path } = await importOne();
    for (const amount of [10.5, 3_000_000_000]) {
      await api.patch(path).set(auth).send({ amount }).expect(200);
      expect((await api.post(`${path}/confirm`).set(auth)).status).toBe(400);
    }
  });

  it("rejected receipts are not imported again", async () => {
    const { auth, path } = await importOne();
    expect((await api.post(`${path}/reject`).set(auth)).body.data.status).toBe("REJECTED");
    expect((await api.post(`${path}/confirm`).set(auth)).status).toBe(409);
    expect(await sync(auth)).toMatchObject({ foundCount: 0 });
    expect(await transactions(auth)).toEqual([]);
  });

  it("users cannot see or change each other's receipts", async () => {
    const { path, auth } = await importOne();
    const other = (await connectedUser()).auth;
    expect((await list(other)).total).toBe(0);
    expect((await api.get("/api/gmail/sync-status").set(other)).body.data).toBeNull();
    expect((await api.get(path).set(other)).status).toBe(404);
    expect((await api.patch(path).set(other).send({ amount: 1 })).status).toBe(404);
    expect((await api.post(`${path}/confirm`).set(other)).status).toBe(404);
    expect((await api.post(`${path}/reject`).set(other)).status).toBe(404);
    expect((await api.get(path).set(auth)).body.data.status).toBe("PENDING_REVIEW");
  });

  it("refuses bad input", async () => {
    const { auth, path } = await importOne();
    const bad = [
      {}, { amount: 0 }, { amount: "5" }, { amount: null }, { currency: "XX" }, { date: "30-12-2026" },
      { category: "Food" }, { amountIdr: 1.5 }, { status: "CONFIRMED" }, { merchant: "" }, { transactionId: "x" },
    ];
    for (const body of bad) expect((await api.patch(path).set(auth).send(body)).status).toBe(400);
    for (const query of ["page=0", "pageSize=101", "status=OLD", "x=1"]) {
      expect((await api.get(`/api/gmail/receipts?${query}`).set(auth)).status).toBe(400);
    }
    expect((await api.get("/api/gmail/receipts/abc").set(auth)).status).toBe(404);
  });

  it("shows receipts in pages", async () => {
    const { auth } = await connectedUser();
    google.messages = [1, 2, 3].map((n) => receipt(`p${n}`, `Receipt from Shop ${n}`, `Total: Rp ${n}.000`));
    await sync(auth);
    const page = await list(auth, "?page=2&pageSize=2");
    expect(page).toMatchObject({ page: 2, pageSize: 2, total: 3 });
    expect(page.items).toHaveLength(1);
  });
});

describe("many receipts", () => {
  type Item = { id: string; gmailMessageId: string; status: string; flags: string[] };
  const shop = (n: number, day: number) =>
    receipt(`b${n}`, `Receipt from Shop ${n}`, `Date: 2026-12-${day}\nTotal: Rp ${n}.000`);
  const names = (items: Item[]) => items.map((item) => item.gmailMessageId);
  const confirmMany = (auth: Auth, body: object) => api.post("/api/gmail/receipts/confirm").set(auth).send(body);
  const waiting = async (auth: Auth) => names((await list(auth, "?status=PENDING_REVIEW")).items).sort();
  const transactionCount = async (auth: Auth) => (await api.get("/api/transactions").set(auth)).body.data.total;

  // b1 to b3 are fine, "none" has no total, and "copy" looks the same as b1.
  async function importMany() {
    const { user, auth } = await connectedUser();
    google.messages = [shop(1, 10), shop(2, 20), shop(3, 15), receipt("none", "Receipt from Shop 4", "Date: 2026-12-01")];
    await sync(auth);
    google.messages.push(receipt("copy", "Receipt from Shop 1", "Date: 2026-12-10\nTotal: Rp 1.000"));
    await sync(auth);
    return { user, auth, items: (await list(auth)).items as Item[] };
  }

  it("sorts by the date of the receipt", async () => {
    const { auth } = await connectedUser();
    google.messages = [shop(1, 10), shop(2, 20), shop(3, 15)];
    await sync(auth);
    expect(names((await list(auth)).items)).toEqual(["b2", "b3", "b1"]);
    expect(names((await list(auth, "?order=asc")).items)).toEqual(["b1", "b3", "b2"]);
    expect((await api.get("/api/gmail/receipts?order=up").set(auth)).status).toBe(400);
  });

  it("confirms the chosen receipts only", async () => {
    const { auth, items } = await importMany();
    const ids = items.filter((item) => ["b1", "b2", "none"].includes(item.gmailMessageId)).map((item) => item.id);
    const res = await confirmMany(auth, { ids }).expect(200);
    expect(res.body.data).toEqual({ confirmed: 2, left: 1 });
    expect(await waiting(auth)).toEqual(["b3", "copy", "none"]);
    expect(await transactionCount(auth)).toBe(2);
    expect((await confirmMany(auth, { ids: ids.slice(0, 2) })).body.data.confirmed).toBe(0); // only once
    expect(await transactionCount(auth)).toBe(2);
  });

  it("confirms all, but leaves unclear receipts and other users alone", async () => {
    const other = await importMany();
    const { auth, items } = await importMany();
    const manual = { merchant: "Shop 3", amount: 3000, date: "2026-12-15", category: "OTHER" };
    await api.post("/api/transactions").set(auth).send(manual).expect(201); // added after the import

    expect((await confirmMany(auth, { all: true })).body.data).toEqual({ confirmed: 2, left: 3 });
    expect(await waiting(auth)).toEqual(["b3", "copy", "none"]);
    const b3 = items.find((item) => item.gmailMessageId === "b3")!;
    expect((await api.get(`/api/gmail/receipts/${b3.id}`).set(auth)).body.data.flags).toContain("POSSIBLE_DUPLICATE");

    await confirmMany(auth, { ids: other.items.map((item) => item.id) }).expect(200);
    expect(await waiting(other.auth)).toHaveLength(5);
  });

  it("refuses bad input", async () => {
    const { auth } = await createUser();
    for (const body of [{}, { ids: [] }, { ids: ["x"] }, { all: false }, { all: true, ids: [randomUUID()] }]) {
      expect((await confirmMany(auth, body)).status).toBe(400);
    }
    expect((await api.post("/api/gmail/receipts/confirm").send({ all: true })).status).toBe(401);
  });

  it("the daily job confirms receipts that waited a week, also without Gmail", async () => {
    const { user, auth, items } = await importMany();
    const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000);
    await db.importedReceipt.updateMany({ where: { userId: user.id }, data: { createdAt: daysAgo(7.1) } });
    const b2 = items.find((item) => item.gmailMessageId === "b2")!;
    await db.importedReceipt.update({ where: { id: b2.id }, data: { createdAt: daysAgo(6.9) } });
    await db.gmailConnection.deleteMany();

    const secret = { Authorization: `Bearer ${process.env.CRON_SECRET}` };
    const res = await api.get("/api/cron/sync").set(secret).expect(202);
    expect(res.body.data).toEqual({ started: 0, confirmed: 2 });
    expect(await waiting(auth)).toEqual(["b2", "copy", "none"]);
  });
});

describe("possible duplicates", () => {
  it("finds the same reference, and the same amount one day apart", async () => {
    const { auth } = await connectedUser();
    const make = (id: string, ref: string, date: string, total: string) =>
      receipt(id, "Receipt from Kopi Kita", `Order ID: ${ref}\nDate: ${date}\nTotal: ${total}`);
    google.messages = [
      make("d1", "REF-1111", "2026-12-10", "Rp 20.000"),
      make("d2", "REF-1111", "2026-11-01", "Rp 99.000"), // same reference
      make("d3", "REF-3333", "2026-12-11", "Rp 20.000"), // same amount, 1 day later
      make("d4", "REF-4444", "2026-12-13", "Rp 20.000"), // too far away
      make("d5", "REF-5555", "2026-12-10", "USD 20000"), // other currency
    ];
    await sync(auth);
    const items: { gmailMessageId: string; id: string; flags: string[]; duplicateReceiptId: string | null }[] =
      (await list(auth)).items;
    const get = (id: string) => items.find((item) => item.gmailMessageId === id)!;
    expect(get("d1").flags).toEqual([]);
    expect(get("d2")).toMatchObject({ flags: ["POSSIBLE_DUPLICATE"], duplicateReceiptId: get("d1").id });
    expect(get("d3")).toMatchObject({ flags: ["POSSIBLE_DUPLICATE"], duplicateReceiptId: get("d1").id });
    expect(get("d4").flags).toEqual([]);
    expect(get("d5").flags).toEqual([]);
  });

  it("compares with manual transactions, but the user can still confirm", async () => {
    const { auth } = await connectedUser();
    const manual = await api.post("/api/transactions").set(auth)
      .send({ merchant: "STARBUCKS", amount: 35000, date: "2026-12-29", category: "FOOD_BEVERAGE" });
    google.messages = [coffee()];
    await sync(auth);
    const [item] = (await list(auth)).items;
    expect(item).toMatchObject({ flags: ["POSSIBLE_DUPLICATE"], duplicateTransactionId: manual.body.data.id });
    await api.post(`/api/gmail/receipts/${item.id}/confirm`).set(auth).expect(201);
  });

  it("does not compare with another user's data", async () => {
    google.messages = [coffee("shared")];
    const a = await connectedUser();
    const b = await connectedUser();
    await sync(a.auth);
    await sync(b.auth);
    expect((await list(b.auth)).items[0].flags).toEqual([]);
  });
});

it("a failing Gmail search ends the sync safely", async () => {
  const { auth } = await connectedUser();
  google.intercept = async (path) => (path.endsWith("/messages") ? apiError(403, "accessNotConfigured") : undefined);
  expect(await sync(auth)).toMatchObject({ status: "FAILED", errorCode: "GMAIL_API_DISABLED" });
});

it("the daily sync needs the secret and syncs every connected user", async () => {
  await db.gmailConnection.deleteMany(); // users of the other tests
  const users = [await connectedUser(), await connectedUser()];
  const expired = await connectedUser();
  await db.gmailConnection.update({ where: { userId: expired.user.id }, data: { status: "NEEDS_RECONNECT" } });
  google.messages = [coffee()];

  await api.get("/api/cron/sync").expect(401);
  await api.get("/api/cron/sync").set("Authorization", "Bearer wrong").expect(401);
  await api.get("/api/cron/sync").set(users[0].auth).expect(401); // a user token is not enough
  expect(google.requests).toHaveLength(0);

  const secret = { Authorization: `Bearer ${process.env.CRON_SECRET}` };
  const res = await api.get("/api/cron/sync").set(secret).expect(202);
  expect(res.body.data).toEqual({ started: 2, confirmed: 0 });
  for (const { auth } of users) {
    await vi.waitFor(async () =>
      expect((await api.get("/api/gmail/sync-status").set(auth)).body.data.status).toBe("COMPLETED"),
    );
    expect((await list(auth, "?status=PENDING_REVIEW")).total).toBe(1);
  }
  expect((await api.get("/api/gmail/sync-status").set(expired.auth)).body.data).toBeNull();
});

describe("GoPay statement", () => {
  const statementEmail = (id: string, body: gmail_v1.Schema$MessagePartBody): gmail_v1.Schema$Message => {
    const message = email({ id, subject: "Riwayat transaksi GoPay", text: "Halo Budi" });
    const { headers, ...text } = message.payload!;
    return {
      ...message,
      internalDate: String(new Date("2027-01-01T14:48:00+07:00").getTime()),
      payload: {
        mimeType: "multipart/mixed",
        headers,
        parts: [text, { mimeType: "application/pdf", filename: "GoPay Transaction History (1).pdf", body }],
      },
    };
  };
  const inline = (id: string, pages: Row[][]) =>
    statementEmail(id, { data: statementPdf(pages).toString("base64url") });

  it("downloads the PDF, imports each row once and confirms equal payments", async () => {
    const { auth } = await connectedUser();
    google.messages = [statementEmail("st1", { attachmentId: "att", size: 5000 })];
    google.intercept = async (path) =>
      path.endsWith("/messages/st1/attachments/att") ? reply(200, { data: statementPdf(allRows).toString("base64url") }) : undefined;

    expect(await sync(auth)).toMatchObject({ status: "COMPLETED", errorCode: null, foundCount: 1, importedCount: 4 });
    expect(google.calls("/gmail/v1/users/me/messages")[0].query.get("q")).toContain(RECEIPT_QUERY);
    const before = await list(auth);
    expect(before.total).toBe(4);
    expect(before.items.flatMap((item: { flags: string[] }) => item.flags)).not.toContain("POSSIBLE_DUPLICATE");

    expect(await sync(auth)).toMatchObject({ foundCount: 0 });
    // The email has no details, so reading it again must not damage the rows.
    expect(await sync(auth, "/api/gmail/receipts/read-again")).toMatchObject({ foundCount: 0 });
    expect((await list(auth)).items).toEqual(before.items);

    const confirmed = await api.post("/api/gmail/receipts/confirm").set(auth).send({ all: true });
    expect(confirmed.body.data).toEqual({ confirmed: 4, left: 0 });
    const { items } = (await api.get("/api/transactions").set(auth)).body.data;
    expect(items[0]).toMatchObject({ merchant: "Reddog", amount: 51200, date: "2026-12-31", paymentMethod: "GoPay" });
  });

  it("leaves out transactions of an earlier statement", async () => {
    const { auth } = await connectedUser();
    google.messages = [inline("a", [[wrapped]])];
    await sync(auth);
    google.messages = [inline("c", [[wrapped]]), inline("b", [[food, wrapped]]), ...google.messages];
    expect(await sync(auth)).toMatchObject({ foundCount: 2, importedCount: 1, skippedCount: 1 });
    expect((await list(auth)).total).toBe(2);
    expect((await list(auth, "?status=SKIPPED")).items[0].skipReason).toBe("ALREADY_IMPORTED");
    expect(await sync(auth)).toMatchObject({ foundCount: 0 });
  });

  it("skips a statement with only top-ups, and reads it once", async () => {
    const { auth } = await connectedUser();
    google.messages = [inline("top", [[topUp]])];
    expect(await sync(auth)).toMatchObject({ importedCount: 0, skippedCount: 1 });
    expect((await list(auth, "?status=SKIPPED")).items[0].skipReason).toBe("NO_EXPENSES");
    expect(await sync(auth)).toMatchObject({ foundCount: 0 });
  });

  it("remembers a corrected category for the next statement, also for another branch", async () => {
    const { auth } = await connectedUser();
    const bowl = (place: string, id: string): Row => ({ ...food, name: [`Sec Bowl, ${place}`], id: [id] });
    google.messages = [inline("s1", [[bowl("Kemanggisan", "0720261226005359toA")]])];
    await sync(auth);
    const [first] = (await list(auth)).items;
    expect(first).toMatchObject({ merchant: "Sec Bowl", category: "OTHER" });
    await api.patch(`/api/gmail/receipts/${first.id}`).set(auth).send({ category: "FOOD_BEVERAGE" });

    google.messages = [inline("s2", [[bowl("Palmerah", "0720270105005359toB")]])];
    await sync(auth);
    const next = (await list(auth)).items.find((item: { id: string }) => item.id !== first.id);
    expect(next).toMatchObject({ merchant: "Sec Bowl", category: "FOOD_BEVERAGE" });
    expect(next.flags).not.toContain("UNCERTAIN_CATEGORY");
  });

  it("warns when the same purchase also had its own receipt", async () => {
    const { auth } = await connectedUser();
    google.messages = [email({ id: "own", subject: "Receipt from Solaria", text: "Date: 2026-12-28\nTotal: Rp 43.500" })];
    await sync(auth);
    google.messages = [inline("st", [[wrapped]])];
    await sync(auth);
    const row = (await list(auth)).items.find((item: { statementLine: number }) => item.statementLine === 1);
    expect(row.flags).toContain("POSSIBLE_DUPLICATE");
  });

  it("tries again later when the PDF cannot be downloaded", async () => {
    const { auth } = await connectedUser();
    google.messages = [statementEmail("t", { attachmentId: "att" })];
    google.intercept = async (path) => (path.includes("/attachments/") ? reply(503) : undefined);
    expect(await sync(auth)).toMatchObject({ failedCount: 1, errorCode: "SOME_MESSAGES_NOT_READ" });
    expect((await list(auth)).total).toBe(0);
  });
});
