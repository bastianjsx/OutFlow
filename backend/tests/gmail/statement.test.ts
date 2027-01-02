import { expect, it } from "vitest";
import { readGopayStatement } from "../../src/services/gmail/gopayStatement.js";
import { allRows, food, statementPdf } from "./statementPdf.js";

it("reads every row of every page", async () => {
  const rows = await readGopayStatement(statementPdf(allRows));
  expect(rows).toHaveLength(6);
  expect(rows![0]).toEqual({
    merchant: "Reddog", description: "Jl. Contoh Raya", amount: "51200", currency: "IDR", date: "2026-12-31",
    category: "FOOD_BEVERAGE", transactionRef: "13202612311205154TAbcD1efgID", paymentMethod: "GoPay Saldo",
    items: null, flags: [], skipReason: null,
  });
  expect(rows![1]).toMatchObject({ merchant: "Solaria", description: "Urban Hub Contoh Stand Alone", amount: "43500" });
  // The footer below the last row is not part of it.
  expect(rows![2]).toMatchObject({ merchant: "Jati Mulya", description: null, amount: "2000", category: null });
  expect(rows![4]).toMatchObject({ merchant: "GoPay top up", amount: "200000", category: "TOP_UP" });
  expect(rows![5]).toMatchObject({ amount: "10000000", category: "INCOME", paymentMethod: "GoPay Saldo" });
});

it("does not read another PDF as a statement", async () => {
  expect(await readGopayStatement(statementPdf([[food]], "Promo"))).toBeNull();
  await expect(readGopayStatement(Buffer.from("not a pdf"))).rejects.toThrow();
});
