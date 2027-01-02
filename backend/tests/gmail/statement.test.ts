import { expect, it } from "vitest";
import { readGopayStatement } from "../../src/services/gmail/gopayStatement.js";
import { allRows, food, statementPdf } from "./statementPdf.js";

it("reads the expenses of every page, without top-ups and other money in", async () => {
  const rows = await readGopayStatement(statementPdf(allRows));
  expect(rows).toHaveLength(4);
  expect(rows![0]).toEqual({
    merchant: "Reddog", description: "Jl. Contoh Raya", amount: "51200", currency: "IDR", date: "2026-12-31",
    category: "FOOD_BEVERAGE", transactionRef: "13202612311205154TAbcD1efgID", paymentMethod: "GoPay Saldo",
    items: null, flags: [], skipReason: null,
  });
  expect(rows![1]).toMatchObject({ merchant: "Solaria", description: "Urban Hub Contoh Stand Alone", amount: "43500" });
  // The footer below the last row is not part of it.
  expect(rows![2]).toMatchObject({ merchant: "Jati Mulya", description: null, amount: "2000", category: null });
  expect(rows![3]).toMatchObject({ merchant: "Jati Mulya", amount: "2000" });
});

it("keeps big expenses, transfers to others and amounts it cannot read", async () => {
  const rows = await readGopayStatement(
    statementPdf([[
      { ...food, amount: "-Rp10.000.000" },
      { ...food, name: ["Transfer ke Budi"] },
      { ...food, amount: "???" },
    ]]),
  );
  expect(rows).toMatchObject([{ amount: "10000000" }, { category: "TRANSFER" }, { amount: null }]);
});

it("ignores cashbacks, also in coins, but not a purchase at a shop with that name", async () => {
  const cashback = (name: string, amount: string) => ({ ...food, name: [name], amount });
  const rows = await readGopayStatement(
    statementPdf([[
      cashback("Mini App Cashback", "28 Coins"),
      cashback("Cashback KANTIN CONTOH LT5 (1)", "-"),
      cashback("Mini App Cashback", "Rp500"),
      cashback("Toko Cashback", "-Rp6.000"),
      { ...food, name: ["Bonus"], amount: "15" },
    ]]),
  );
  expect(rows).toMatchObject([{ merchant: "Toko Cashback", amount: "6000" }]);
});

it("does not read another PDF as a statement", async () => {
  expect(await readGopayStatement(statementPdf([[food]], "Promo"))).toBeNull();
  await expect(readGopayStatement(Buffer.from("not a pdf"))).rejects.toThrow();
});
