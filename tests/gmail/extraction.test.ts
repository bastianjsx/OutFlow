import { describe, expect, it } from "vitest";
import { decodeMessage, type DecodedEmail } from "../../src/services/gmail/decodeMessage.js";
import { ruleExtractor } from "../../src/services/gmail/extractReceipt.js";
import { findDates } from "../../src/services/gmail/parseDate.js";
import { findMoney, parseNumber } from "../../src/services/gmail/parseMoney.js";
import { hideCardNumbers, validateReceipt, type ReceiptDraft } from "../../src/services/gmail/validateReceipt.js";

type Sample = { subject: string; text: string; sender?: string; receivedAt?: string; pdf?: boolean };

async function read({ subject, text, sender = "Shop", receivedAt = "2026-12-30", pdf = false }: Sample) {
  const email: DecodedEmail = {
    subject,
    text: text.trim().split("\n").map((line) => line.trim()).join("\n"),
    senderName: sender,
    senderAddress: "no-reply@shop.example",
    receivedAt: new Date(`${receivedAt}T12:00:00+07:00`),
    hasReceiptAttachment: pdf,
  };
  return validateReceipt(await ruleExtractor.extract(email), email);
}

const receipts: [string, Sample, Partial<ReceiptDraft>][] = [
  [
    "example 1: clear English receipt",
    {
      subject: "Your Starbucks Receipt",
      text: `Merchant: Starbucks
        Date: December 30, 2026
        Item: Iced Americano
        Total: IDR 35,000`,
    },
    {
      merchant: "Starbucks", description: "Iced Americano", amount: "35000", currency: "IDR",
      date: "2026-12-30", category: "FOOD_BEVERAGE", transactionRef: null, paymentMethod: null, flags: [],
    },
  ],
  [
    "example 2: details only in a PDF",
    {
      subject: "Invoice from Toko Maju",
      text: "Tanggal: 28 Desember 2026\nSee the attached PDF for payment details.",
      pdf: true,
    },
    {
      merchant: "Toko Maju", description: null, amount: null, currency: null, date: "2026-12-28", category: "OTHER",
      flags: ["MISSING_AMOUNT", "MISSING_CURRENCY", "UNCERTAIN_CATEGORY", "DETAILS_IN_ATTACHMENT"],
    },
  ],
  [
    "Indonesian receipt with subtotal, discount and tax",
    {
      subject: "Struk pembayaran dari Kopi Kenangan",
      text: `Terima kasih atas pesanan Anda
        No. Pesanan: KK-20261229-001
        Tanggal: 29/12/2026 14:30
        2 x Es Kopi Susu Rp 36.000
        1 x Roti Coklat Rp 15.000
        Subtotal: Rp 51.000
        Diskon: -Rp 5.000
        PPN: Rp 4.600
        Total Pembayaran: Rp 50.600,00
        Metode Pembayaran: GoPay`,
    },
    {
      merchant: "Kopi Kenangan", description: "Es Kopi Susu, Roti Coklat", amount: "50600", currency: "IDR",
      date: "2026-12-29", category: "FOOD_BEVERAGE", transactionRef: "KK-20261229-001", paymentMethod: "GoPay",
      items: [
        { name: "Es Kopi Susu", quantity: 2, price: 36000 },
        { name: "Roti Coklat", quantity: 1, price: 15000 },
      ],
      flags: [],
    },
  ],
  [
    "US dollars made clear by the email",
    {
      subject: "Your receipt from Udemy",
      text: "Order number: UD-99812\nDate: Dec 15, 2026\nTypeScript course\nSubtotal: $40.00\nTax: $4.50\nTotal paid: $44.50\nAll prices are in USD.",
    },
    { merchant: "Udemy", amount: "44.5", currency: "USD", date: "2026-12-15", category: "EDUCATION", transactionRef: "UD-99812", flags: [] },
  ],
  [
    "$ alone is not clear",
    { subject: "Receipt from Corner Books", text: "Date: 2026-12-20\nTotal: $35.00" },
    { amount: "35", currency: null, flags: ["AMBIGUOUS_CURRENCY", "UNCERTAIN_CATEGORY"] },
  ],
  [
    "03/04/2026 is not clear in an English email",
    { subject: "Receipt from Spotify", text: "Date: 03/04/2026\nTotal: USD 9.99", receivedAt: "2026-04-03" },
    { amount: "9.99", currency: "USD", date: "2026-04-03", category: "ENTERTAINMENT", flags: ["AMBIGUOUS_DATE"] },
  ],
  [
    "03/04/2026 is 3 April in an Indonesian email",
    { subject: "Bukti Pembayaran PLN", sender: "PLN", text: "Tanggal: 03/04/2026\nJumlah pembayaran: Rp250.000", receivedAt: "2026-04-03" },
    { merchant: "PLN", amount: "250000", currency: "IDR", date: "2026-04-03", category: "BILLS_UTILITIES", flags: ["MERCHANT_FROM_SENDER"] },
  ],
  [
    "two different totals",
    { subject: "Invoice from Studio Dua", text: "Date: 2026-12-01\nTotal: Rp 100.000\nTotal: Rp 150.000" },
    { amount: null, currency: null, flags: ["AMBIGUOUS_TOTAL", "MISSING_CURRENCY", "UNCERTAIN_CATEGORY"] },
  ],
  [
    "missing date uses the day the email arrived, in Jakarta",
    { subject: "Receipt from Grab Kitchen", text: "Grand Total\nSGD 12.40" },
    { amount: "12.4", currency: "SGD", date: "2026-12-30", flags: ["DATE_FROM_EMAIL", "UNCERTAIN_CATEGORY"] },
  ],
  [
    "missing merchant uses the sender",
    { subject: "Payment confirmation", sender: "Apotek Sehat", text: "Paid on 12 Nov 2026\nAmount paid: IDR 82.500\nPaid with: Visa 4111 1111 1111 1111" },
    { merchant: "Apotek Sehat", amount: "82500", date: "2026-11-12", category: "HEALTHCARE", paymentMethod: "Visa **** 1111", flags: ["MERCHANT_FROM_SENDER"] },
  ],
  [
    "due and delivery dates are not the transaction date",
    { subject: "Invoice from Hotel Santika", text: "Invoice date: 5 January 2026\nDue date: 20 January 2026\nCheck-in: 25 January 2026\nInvoice total: EUR 1.250,50" , receivedAt: "2026-01-05" },
    { merchant: "Hotel Santika", amount: "1250.5", currency: "EUR", date: "2026-01-05", category: "TRAVEL", flags: [] },
  ],
  [
    "total without a currency, which is clear from another line",
    { subject: "Struk Indomaret", sender: "Indomaret", text: "Tgl: 30-12-2026\nSabun\t2\tRp 24.000\nTotal: 24.000" },
    { amount: "24000", currency: "IDR", date: "2026-12-30", category: "SHOPPING", items: [{ name: "Sabun", quantity: 2, price: 24000 }] },
  ],
  [
    "total without any currency",
    { subject: "Receipt from Kiosk", text: "Date: 2026-12-30\nTotal: 24.000" },
    { amount: "24000", currency: null, flags: ["MISSING_CURRENCY", "UNCERTAIN_CATEGORY"] },
  ],
];

it.each(receipts)("%s", async (_name, sample, expected) => {
  const draft = await read(sample);
  expect(draft).toMatchObject(expected);
  if (expected.flags) expect(draft.flags).toEqual(expected.flags);
  expect(draft.skipReason).toBeNull();
});

it("reads a real HTML table from start to end", async () => {
  const html = `<table><tr><td><h2>Your trip with Bluebird</h2></td></tr><tr><td><table>
    <tr><td>Tanggal</td><td>30 Desember 2026</td></tr><tr><td>Tarif</td><td>Rp 60.000</td></tr>
    <tr><td><b>Total Bayar</b></td><td><b>Rp&nbsp;62.500</b></td></tr></table></td></tr></table>`;
  const email = decodeMessage({
    id: "1",
    internalDate: "1798600000000",
    payload: {
      mimeType: "text/html",
      headers: [{ name: "From", value: "Bluebird <x@bluebird.example>" }, { name: "Subject", value: "Your Bluebird receipt" }],
      body: { data: Buffer.from(html).toString("base64url") },
    },
  });
  const draft = validateReceipt(await ruleExtractor.extract(email), email);
  expect(draft).toMatchObject({ merchant: "Bluebird", amount: "62500", currency: "IDR", date: "2026-12-30", category: "TRANSPORTATION", flags: [] });
});

describe("emails that are not purchases", () => {
  it.each([
    ["REFUND", "Refund receipt from Amazon", "Your refund has been processed. Total: $20.00"],
    ["REFUND", "Invoice Tokopedia", "Pengembalian dana telah berhasil. Total: Rp 20.000"],
    ["PAYMENT_FAILED", "Payment confirmation", "Your payment was declined. Total: $20.00"],
    ["PAYMENT_FAILED", "Konfirmasi pembayaran: transaksi gagal", "Total: Rp 20.000"],
    ["CANCELLED", "Order confirmation", "Your order has been cancelled."],
    ["CANCELLED", "Struk: pesanan dibatalkan", "Total: Rp 20.000"],
    ["PAYMENT_PENDING", "Invoice Shopee", "Menunggu pembayaran. Total tagihan: Rp 20.000"],
    ["SHIPPING_UPDATE", "Your order confirmation: package has shipped", "Track your package"],
    ["PROMOTION", "Upload your receipt and get 50% off", "Hurry, only today!"],
  ])("%s: %s", async (reason, subject, text) => {
    expect((await read({ subject, text })).skipReason).toBe(reason);
  });

  it.each([
    ["a promo below a real total", "Struk diskon akhir tahun", "Total: Rp 20.000\nPromo minggu depan"],
    ["a refund policy", "Receipt from Uniqlo", "Total: Rp 20.000\nRefund policy: refunds are possible within 30 days."],
    ["a cancellation policy", "Receipt from Agoda", "Total: USD 20\nFree cancellation before 1 May"],
  ])("does not skip %s", async (_name, subject, text) => {
    expect((await read({ subject, text })).skipReason).toBeNull();
  });
});

describe("numbers and dates", () => {
  it.each([
    ["Rp 35.000", "35000", "IDR"], ["Rp35.000,00", "35000", "IDR"], ["IDR 35,000", "35000", "IDR"],
    ["Rp. 1.250.000", "1250000", "IDR"], ["35,000 IDR", "35000", "IDR"], ["$35.00", "35", null],
    ["US$1,234.56", "1234.56", "USD"], ["S$8.5", "8.5", "SGD"], ["€1.234,56", "1234.56", "EUR"],
    ["Rp35.000,-", "35000", "IDR"],
  ])("money %s", (text, amount, currency) => {
    expect(findMoney(text)).toMatchObject([{ amount, currency }]);
  });

  it.each(["Rp 35rb", "Rp 2 juta", "-Rp 5.000", "- $5.00", "no money"])("does not read %s", (text) => {
    expect(findMoney(text)).toEqual([]);
  });

  it.each(["1.23.456", "1,2345", "1.234,567"])("refuses number %s", (text) => {
    expect(parseNumber(text)).toBeNull();
  });

  it.each([
    ["30 Desember 2026", ["2026-12-30"]], ["1 Agustus 2026", ["2026-08-01"]], ["17 Mei 2026", ["2026-05-17"]],
    ["Dec 30, 2026", ["2026-12-30"]], ["30-Dec-26", ["2026-12-30"]], ["30/12/2026", ["2026-12-30"]],
    ["12/30/2026", ["2026-12-30"]], ["03/04/2026", ["2026-04-03", "2026-03-04"]], ["04/04/2026", ["2026-04-04"]],
  ])("date %s", (text, readings) => {
    expect(findDates(text, false)).toEqual([{ readings }]);
  });

  it("refuses dates that do not exist", () => {
    expect(findDates("30 February 2026, 2026-13-01, 45/45/2026", false)).toEqual([]);
  });

  it("hides card numbers but keeps order numbers", () => {
    expect(hideCardNumbers("Visa 4111-1111-1111-1111")).toBe("Visa **** 1111");
    expect(hideCardNumbers("Order 4111111111111112")).toBe("Order 4111111111111112");
  });
});

it("stays fast on strange, very long text", async () => {
  const start = Date.now();
  for (const piece of ["1.", "total ", "a\t", "Rp 1,", "x 1 ", "your ", "order from "]) {
    const text = piece.repeat(100_000 / piece.length);
    await read({ subject: text.slice(0, 2000), text });
    await read({ subject: "Receipt", text: `${piece.repeat(20)}\n`.repeat(1500) });
  }
  expect(Date.now() - start).toBeLessThan(5000);
});
