import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { db } from "../../src/config/db.js";
import { findPaymentSource } from "../../src/services/gmail/paymentSource.js";
import { createUser } from "../helpers.js";

const cases: [method: string | null, sender: string, expected: string | null][] = [
  ["OVO Cash", "no-reply@grab.com", "OVO"],
  ["Go-Pay", "a@shop.example", "GoPay"],
  ["Shopee Pay", "a@shop.example", "ShopeePay"],
  ["BCA Virtual Account", "a@shop.example", "BCA"],
  ["TAHAPAN - 1234****56", "bca@bca.co.id", "BCA"],
  ["1234****56", "bca@bca.co.id", "BCA"],
  [null, "bca@bca.co.id", "BCA"],
  [null, "a@notbca.co.id", null],
  ["Visa **** 1111", "a@shop.example", "Visa **** 1111"],
  ["Britania Card", "a@shop.example", "Britania Card"],
  [null, "a@shop.example", null],
];

it.each(cases)("%s from %s is %s", (method, sender, expected) => {
  expect(findPaymentSource(method, sender)).toBe(expected);
});

it("the migration gives confirmed receipts the same names", async () => {
  const { user } = await createUser();
  for (const [index, [paymentMethod, sender]] of cases.entries()) {
    const { id } = await db.transaction.create({
      data: { userId: user.id, merchant: String(index), amount: 1, date: new Date("2026-12-01"), category: "OTHER" },
    });
    await db.importedReceipt.create({
      data: {
        userId: user.id, gmailAddress: "a@gmail.com", gmailMessageId: String(index), subject: "", receivedAt: new Date(),
        sender, paymentMethod, status: "CONFIRMED", transactionId: id,
      },
    });
  }
  const file = "prisma/migrations/20261231100000_add_transaction_payment_method/migration.sql";
  const update = readFileSync(file, "utf8").match(/UPDATE[\s\S]*;/)![0];
  // Only the rows of this test, because other tests use the same database.
  await db.$executeRawUnsafe(update.replace(/;\s*$/, ` AND t."userId" = '${user.id}'`));

  const saved = await db.transaction.findMany({ where: { userId: user.id } });
  const names = saved.sort((a, b) => Number(a.merchant) - Number(b.merchant)).map((item) => item.paymentMethod);
  expect(names).toEqual(cases.map(([, , expected]) => expected));
});
