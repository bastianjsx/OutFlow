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
    { amount: "24000", currency: "IDR", date: "2026-12-30", category: "GROCERIES", items: [{ name: "Sabun", quantity: 2, price: 24000 }] },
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

describe("BCA transaction journal", () => {
  // Made-up values in the layout of a real email.
  const rows = (status: string) => [
    ["Status", status], ["Transaction Date", "26 Dec 2026 13:29:48"], ["Transaction Type", "QRIS Payment"],
    ["Payment to", "IDM INDOMARET X"], ["Merchant Location", "JAKARTA, 10000, ID"], ["Acquirer", "BCA"],
    ["Merchant PAN", "936000000000000001"], ["Terminal ID", "A1B2C3"], ["Source of Fund", "TAHAPAN - 1234****56"],
    ["Customer PAN", "9360000000000000002"], ["Total Payment", "IDR 54,300.00"], ["RRN", "111222333"],
    ["Reference No.", "123456789012"],
  ];
  const readJournal = async (status: string, separator: string) => {
    const table = rows(status).map(([label, value]) => `<tr><td>${label}</td><td>${separator}${value}</td></tr>`).join("");
    const html = `<p>Hello BUDI,<br>You just made a transaction through myBCA.</p><table>${table}</table><p>Please save this email.</p>`;
    const email = decodeMessage({
      id: "1",
      internalDate: String(Date.parse("2026-12-26T13:33:00+07:00")),
      payload: {
        mimeType: "text/html",
        headers: [{ name: "From", value: "BCA <bca@bca.co.id>" }, { name: "Subject", value: "Internet Transaction Journal" }],
        body: { data: Buffer.from(html).toString("base64url") },
      },
    });
    return validateReceipt(await ruleExtractor.extract(email), email);
  };

  it.each([[": "], [":</td><td>"], [""]])("reads all fields with separator '%s'", async (separator) => {
    expect(await readJournal("Successful", separator)).toEqual({
      merchant: "IDM INDOMARET X", description: null, amount: "54300", currency: "IDR", date: "2026-12-26",
      category: "GROCERIES", transactionRef: "123456789012", paymentMethod: "TAHAPAN - 1234****56",
      items: null, flags: [], skipReason: null,
    });
  });

  it("skips a failed payment", async () => {
    expect((await readJournal("Failed", ": ")).skipReason).toBe("PAYMENT_FAILED");
  });
});

it("reads a Midtrans payment, with an HTML code in the subject", async () => {
  // Made-up values in the layout of a real email.
  const html = `<h1>Domino's Pizza</h1><table><tr><td>Date: <b>14 Desember 2026 - 20:15:21</b></td></tr>
      <tr><td>Total Payment</td></tr><tr><td>IDR 56.000</td></tr></table>
    <table><tr><td>Transaction status</td><td>Success</td></tr><tr><td>Order ID</td><td>1700000001</td></tr>
      <tr><td>Payment method</td><td>GoPay</td></tr></table>
    <p>Dear Budi Santoso</p><p>Thank you! We have received your payment. Please find your order details below:</p>`;
  const email = decodeMessage({
    id: "1",
    internalDate: String(Date.parse("2026-12-14T20:34:00+07:00")),
    payload: {
      mimeType: "text/html",
      headers: [
        { name: "From", value: "Domino's Pizza <noreply@midtrans.com>" },
        { name: "Subject", value: "Thank you for your purchase - Domino&#x27;s Pizza - 1700000001" },
      ],
      body: { data: Buffer.from(html).toString("base64url") },
    },
  });
  expect(email.subject).toBe("Thank you for your purchase - Domino's Pizza - 1700000001");
  expect(validateReceipt(await ruleExtractor.extract(email), email)).toMatchObject({
    merchant: "Domino's Pizza", amount: "56000", currency: "IDR", date: "2026-12-14", category: "FOOD_BEVERAGE",
    transactionRef: "1700000001", paymentMethod: "GoPay", flags: [], skipReason: null,
  });
});

it.each([
  ["FOOD_BEVERAGE", "KFC - Shell S Parman"],
  ["TRANSPORTATION", "Shell S Parman - KFC"],
  ["STEAM", "Steam Games"],
  ["GROCERIES", "Indomaret Rumah Sakit Contoh"],
  ["GROCERIES", "LAWSON CAB SYAHDAN"],
  ["GROCERIES", "CIRCLE K CONTOH"],
  ["GROCERIES", "CK CONTOH"],
  ["GROCERIES", "ALFAMART CONTOH"],
  ["GROCERIES", "FMI QR CONTOH 2"],
  ["GROCERIES", "Family Mart Contoh"],
  ["HEALTHCARE", "RS CONTOH"],
  ["HEALTHCARE", "RSUD Contoh"],
  ["HEALTHCARE", "RSPI Contoh"],
  ["HEALTHCARE", "Rumah Sakit Contoh"],
  ["LIFESTYLE", "UNIQLO CONTOH"],
  ["LIFESTYLE", "H&M Contoh"],
  ["ENTERTAINMENT", "Codashop"],
  ["ENTERTAINMENT", "PlayStation Store"],
  ["ENTERTAINMENT", "Riot Games"],
  ["LIFESTYLE", "Contoh Barbershop"],
  ["LIFESTYLE", "SALON CONTOH"],
  ["LIFESTYLE", "Contoh Gym"],
  ["SHOPPING", "TikTok Shop"],
  ["SHOPPING", "Tokopedia"],
  ["SHOPPING", "Shopee"],
])("the first word of a shop name decides: %s for %s", async (category, shop) => {
  const draft = await read({ subject: "Receipt", text: `Merchant: ${shop}\nDate: 2026-12-29\nTotal: Rp 65.500` });
  expect(draft).toMatchObject({ category, flags: [] });
});

it("two categories in the items stay unclear", async () => {
  const text = "Merchant: Toko Contoh\nItem: Kopi, obat\nDate: 2026-12-29\nTotal: Rp 65.500";
  expect(await read({ subject: "Receipt", text })).toMatchObject({ category: "OTHER", flags: ["UNCERTAIN_CATEGORY"] });
});

describe("Steam", () => {
  it("reads a purchase", async () => {
    const draft = await read({
      subject: "Thank you for your Steam purchase!",
      sender: "Steam Support",
      text: `Hello budi,
        Thank you for your recent transaction on Steam.
        Contoh Game\tRp 149 999
        Subtotal (excl. VAT):\tRp 135 134
        VAT at 11%:\tRp 14 865
        Total:\tRp 149 999
        Payment method:\tGoPay
        Invoice:\t1234567890123456789
        Date issued:\t14 Dec, 2026 @ 8:34pm WIB`,
    });
    expect(draft).toMatchObject({
      merchant: "Steam", amount: "149999", currency: "IDR", date: "2026-12-14", category: "STEAM",
      paymentMethod: "GoPay", flags: [], skipReason: null,
    });
  });

  it.each(["Steam Support", "Steam Store"])("uses Steam as the shop for %s", async (sender) => {
    const draft = await read({
      subject: "Thank you for your Community Market purchase", sender, text: "Date: 2026-12-27\nTotal: Rp 65 378",
    });
    expect(draft).toMatchObject({ merchant: "Steam", amount: "65378", category: "STEAM", flags: [] });
  });

  it.each([["STEAM", "STEAMGAMES.COM"], ["OTHER", "CUCI STEAM JAYA"], ["OTHER", "STEAM MOTOR 88"]])(
    "%s: %s",
    async (category, shop) => {
      const text = `Transaction Type: QRIS Payment\nPayment to: ${shop}\nTotal Payment: IDR 20,000.00`;
      expect((await read({ subject: "Internet Transaction Journal", text })).category).toBe(category);
    },
  );
});

describe("Google Play receipt", () => {
  // Made-up values. The item name and its second line can be in one cell or in two rows.
  it.each([
    `<tr><td>Contoh Membership (YouTube)<br>Auto-renewing subscription</td><td>Rp 12.900/month</td></tr>`,
    `<tr><td>Contoh Membership (YouTube)</td><td>Rp 12.900/month</td></tr><tr><td>Auto-renewing subscription</td></tr>`,
  ])("reads a subscription %#", async (item) => {
    const html = `<h1>Thank you</h1><p>Your subscription from Google Digital Inc. on Google Play continues and you've been charged. <a href="x">Manage your subscriptions</a></p>
      <p><b>Order number:</b> GPA.1111-2222-3333-44444..5<br><b>Order date:</b> Dec 15, 2026 3:08:05\u202fPM GMT+7<br><b>Your account:</b> budi@example.com</p>
      <table><tr><th>Item</th><th>Price</th></tr>${item}<tr><td></td><td>Total: Rp 12.900/month (Includes VAT of Rp 1.278)</td></tr></table>`;
    const email = decodeMessage({
      id: "1",
      internalDate: String(Date.parse("2026-12-15T15:08:00+07:00")),
      payload: {
        mimeType: "text/html",
        headers: [{ name: "From", value: "Google Play <googleplay-noreply@google.com>" }, { name: "Subject", value: "Your Google Play Order Receipt from Dec 15, 2026" }],
        body: { data: Buffer.from(html).toString("base64url") },
      },
    });
    expect(validateReceipt(await ruleExtractor.extract(email), email)).toMatchObject({
      merchant: "Google Play", description: "Contoh Membership (YouTube)", amount: "12900", currency: "IDR",
      date: "2026-12-15", category: "ENTERTAINMENT", transactionRef: "GPA.1111-2222-3333-44444..5", flags: [], skipReason: null,
    });
  });
});

describe("income, top-ups and transfers", () => {
  const journal = (rows: string) => `Hello BUDI SANTOSO,\nStatus: Successful\nTransaction Date: 26 Dec 2026\n${rows}`;
  it.each([
    ["TOP_UP", "Internet Transaction Journal", journal("Transaction Type: Top Up\nPayment to: GOPAY\nTotal Payment: IDR 100,000.00")],
    ["TOP_UP", "Internet Transaction Journal", journal("Transaction Type: Virtual Account\nPayment to: OVO\nTotal Payment: IDR 100,000.00")],
    ["TOP_UP", "Bukti pembayaran isi saldo DANA", "Tanggal: 26 Desember 2026\nTotal: Rp 100.000"],
    ["TRANSFER", "Internet Transaction Journal", journal("Transaction Type: Transfer\nBeneficiary Name: Budi Santoso\nTransfer Amount: IDR 100,000.00")],
    ["INCOME", "Internet Transaction Journal", journal("You have received a transfer\nFrom: SITI\nTransfer Amount: IDR 100,000.00")],
    ["INCOME", "Transfer masuk", "Tanggal: 26 Desember 2026\nPengirim: SITI\nJumlah transfer: Rp 100.000"],
  ])("%s: %s", async (category, subject, text) => {
    expect(await read({ subject, text })).toMatchObject({ category, amount: "100000", date: "2026-12-26", skipReason: null });
  });

  it("uses the sender of the money as the merchant for income", async () => {
    expect((await read({ subject: "Transfer masuk", text: "Dari: SITI\nJumlah transfer: Rp 5.000" })).merchant).toBe("SITI");
  });

  it("a transfer to somebody else is also a transfer", async () => {
    const draft = await read({
      subject: "Internet Transaction Journal",
      text: journal("Transaction Type: Transfer\nBeneficiary Name: SITI\nTransfer Amount: IDR 100,000.00"),
    });
    expect(draft).toMatchObject({ merchant: "SITI", category: "TRANSFER", flags: [] });
  });

  // Made-up values in the layout of a real BCA email.
  it.each([
    ["Transfer to BCA Virtual Account", "PT DOMPET ANAK BANGSA / GOPAY TOPUP", "TOP_UP", []],
    ["Transfer to BCA Virtual Account", "PT CONTOH / OVO", "TOP_UP", []],
    ["Transfer to BCA Virtual Account", "PT CONTOH JAYA", "TRANSFER", []],
    ["Transfer to BCA Account", "DANA PUTRI", "TRANSFER", []],
    ["Transfer to BCA Virtual Account", "PT CONTOH / TOKOPEDIA", "SHOPPING", []],
    ["QRIS Transfer", "WARUNG CONTOH", "FOOD_BEVERAGE", []],
    ["QRIS Transfer", "CONTOH JAYA", "OTHER", ["UNCERTAIN_CATEGORY"]],
  ])("%s to %s is %s", async (type, company, category, flags) => {
    const text = journal(
      `Transfer Type\t: ${type}\nBCA Virtual Account No.\t: 70001081234567890\nName\t: GP-081234567890\n` +
        `Company/Product Name\t: ${company}\nPay Amount\t: IDR 200,000.00\nAdmin Fee\t: IDR 1,000.00\n` +
        "Total Payment\t: IDR 201,000.00\nDescription\t:\nReference No.\t: 9527120261225TVA63",
    );
    expect(await read({ subject: "Internet Transaction Journal", text })).toMatchObject({
      merchant: company, amount: "201000", currency: "IDR", category, flags,
    });
  });

  it.each([
    ["a game top-up", "Receipt from Codashop", "Item: Top up Mobile Legends\nTotal: Rp 20.000"],
    ["a shop that received your payment", "Receipt from Toko", "Kami telah menerima pembayaran Anda.\nWe have received your payment.\nTotal: Rp 20.000"],
    ["paying with a wallet", "Receipt from Toko", "Metode pembayaran: GoPay\nTotal: Rp 20.000"],
  ])("%s is still spending", async (_name, subject, text) => {
    expect(["INCOME", "TOP_UP", "TRANSFER"]).not.toContain((await read({ subject, text })).category);
  });
});

it.each([
  ["another amount", "Total Paid: Rp 9.000\nTotal Paid: 8.000"],
  ["another currency", "Total Paid: USD 9.00\nTotal Paid: SGD 9.00"],
])("two totals with %s stay unclear", async (_name, text) => {
  const draft = await read({ subject: "Receipt from Shop", text });
  expect(draft.amount).toBeNull();
  expect(draft.flags).toContain("AMBIGUOUS_TOTAL");
});

describe("Grab receipts", () => {
  // Made-up values in the layout of real emails.
  const readGrab = async (html: string, receivedAt: string) => {
    const email = decodeMessage({
      id: "1",
      internalDate: String(Date.parse(receivedAt)),
      payload: {
        mimeType: "text/html",
        headers: [{ name: "From", value: "Grab <no-reply@grab.com>" }, { name: "Subject", value: "Your Grab E-Receipt" }],
        body: { data: Buffer.from(html).toString("base64url") },
      },
    });
    return validateReceipt(await ruleExtractor.extract(email), email);
  };

  it("reads a ride", async () => {
    const draft = await readGrab(
      `<table><tr><td><b>Bike Hemat</b><h1>Hope you enjoyed<br>your ride!</h1>
        <div>Picked up on 17 December 2026</div><div>Booking ID: A-B1C2D3E4F5G6</div></td><td><img src="x"></td></tr></table>
      <table><tr><td>Total Paid</td><td>Rp12.500</td></tr></table>
      <p>Receipt issued by the driver <a href="x">Budi</a>.</p>
      <table><tr><td>Breakdown</td></tr><tr><td>Fare</td><td>12.500</td></tr>
        <tr><td>Total Paid</td><td>12.500</td></tr></table>`,
      "2026-12-17T07:29:00+07:00",
    );
    expect(draft).toMatchObject({
      merchant: "Grab", amount: "12500", currency: "IDR", date: "2026-12-17",
      category: "TRANSPORTATION", transactionRef: "A-B1C2D3E4F5G6", flags: [], skipReason: null,
    });
  });

  // The top shows what you paid. The list below has the food and the total of the whole group.
  it.each([
    ["Rp 8760", "8760"],
    ["Rp 114000", "114000"], // one person paid for everybody
  ])("takes only your own total of a group order: %s", async (paid, amount) => {
    const draft = await readGrab(
      `<h2>Selamat menikmati makanan Anda!</h2>
      <table><tr><td><b>TOTAL</b><br>${paid}</td><td><b>TANGGAL | WAKTU</b><br>13 Dec 26 19:01 +0700</td></tr></table>
      <table><tr><td><div>Jenis Kendaraan:</div><div>Group Order GrabFood</div><div>Diterbitkan untuk</div><div>Budi</div>
        <div>Pesanan ID</div><div>A-Z9Y8X7W6V5</div><div>Pesanan Dari:</div><div>Contoh Jaya - Kota</div></td>
      <td><table><tr><td>Detail Pembayaran:</td></tr><tr><td>Semua orang membayar pesanan mereka sendiri</td></tr>
        <tr><td>1x &nbsp; Milk Tea</td><td>Rp 26000</td></tr><tr><td>1x &nbsp; Mango Yogurt</td><td>Rp 88000</td></tr>
        <tr><td>Subtotal</td><td>Rp 114000</td></tr><tr><td>TOTAL (INCL. TAX)</td><td>Rp 114000</td></tr>
        <tr><td>Total Pembayaran</td><td>Rp 114000</td></tr></table></td></tr></table>`,
      "2026-12-13T19:53:00+07:00",
    );
    expect(draft).toMatchObject({
      merchant: "Contoh Jaya - Kota", amount, currency: "IDR", date: "2026-12-13", category: "FOOD_BEVERAGE",
      description: "Group order", items: null, flags: [], skipReason: null,
    });
  });

  const headers = [
    // The label and value can be in one cell, or in two rows.
    `<tr><td><b>TOTAL</b><br>Rp 41500</td><td><b>TANGGAL | WAKTU</b><br>17 Dec 26 17:21 +0700</td></tr>`,
    `<tr><td>TOTAL</td><td>TANGGAL | WAKTU</td></tr><tr><td>Rp 41500</td><td>17 Dec 26 17:21 +0700</td></tr>`,
  ];
  it.each(headers)("reads a food order %#", async (header) => {
    const draft = await readGrab(
      `<h2>Selamat menikmati makanan Anda!</h2><table>${header}</table>
      <table><tr><td><div>Jenis Kendaraan:</div><div>GrabFood</div><div>Diterbitkan untuk</div><div>Budi</div>
        <div>Pesanan ID</div><div>A-Z9Y8X7W6V5</div><div>Pesanan Dari:</div><div>Dapur Contoh! - Kota</div>
        <div>Jl. Contoh No. 23, RT 001 / RW 011, 10000</div><div>Lokasi Pengantaran:</div><div>Jl. Lain No. 1</div></td>
      <td><table><tr><td>Detail Pembayaran:</td></tr><tr><td>OVO Cash :</td><td>Rp 41500</td></tr>
        <tr><td>Detail Pembayaran:</td><td>Jumlah:</td></tr>
        <tr><td>1x &nbsp; Chicken Katsu With Sauce</td><td>Rp 65000</td></tr>
        <tr><td>Subtotal</td><td>Rp 65000</td></tr><tr><td>Pajak</td><td>Rp 5900</td></tr>
        <tr><td>Biaya Pengiriman</td><td>Rp 4000</td></tr><tr><td>Rp10.000 off delivery</td><td>- Rp 4000</td></tr>
        <tr><td>DISKONABC</td><td>- Rp 25500</td></tr><tr><td>Biaya Pemesanan</td><td>Rp 2000</td></tr>
        <tr><td>TOTAL (INCL. TAX)</td><td>Rp 41500</td></tr></table></td></tr></table>`,
      "2026-12-17T17:40:00+07:00",
    );
    expect(draft).toEqual({
      merchant: "Dapur Contoh! - Kota", description: "Chicken Katsu With Sauce", amount: "41500", currency: "IDR",
      date: "2026-12-17", category: "FOOD_BEVERAGE", transactionRef: "A-Z9Y8X7W6V5", paymentMethod: "OVO Cash",
      items: [{ name: "Chicken Katsu With Sauce", quantity: 1, price: 65000 }], flags: [], skipReason: null,
    });
  });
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
    ["NO_TOTAL", "Update your payment method", "Your card expires soon."],
    ["NO_TOTAL", "Cara pembayaran baru", "Lihat caranya di aplikasi."],
    ["PAYMENT_PENDING", "Your upcoming payment", "Total: Rp 20.000"],
  ])("%s: %s", async (reason, subject, text) => {
    expect((await read({ subject, text })).skipReason).toBe(reason);
  });

  it.each([
    ["a promo below a real total", "Struk diskon akhir tahun", "Total: Rp 20.000\nPromo minggu depan"],
    ["a refund policy", "Receipt from Uniqlo", "Total: Rp 20.000\nRefund policy: refunds are possible within 30 days."],
    ["a cancellation policy", "Receipt from Agoda", "Total: USD 20\nFree cancellation before 1 May"],
    ["a payment with a total", "Pembayaran berhasil", "Total: Rp 20.000"],
    ["a receipt without a total", "Payment receipt", "Thank you!"],
  ])("does not skip %s", async (_name, subject, text) => {
    expect((await read({ subject, text })).skipReason).toBeNull();
  });

  it("does not skip a payment with the details in a PDF", async () => {
    expect((await read({ subject: "Your payment", text: "See the PDF.", pdf: true })).skipReason).toBeNull();
  });
});

describe("numbers and dates", () => {
  it.each([
    ["Rp 35.000", "35000", "IDR"], ["Rp35.000,00", "35000", "IDR"], ["IDR 35,000", "35000", "IDR"],
    ["Rp. 1.250.000", "1250000", "IDR"], ["35,000 IDR", "35000", "IDR"], ["$35.00", "35", null],
    ["US$1,234.56", "1234.56", "USD"], ["S$8.5", "8.5", "SGD"], ["€1.234,56", "1234.56", "EUR"],
    ["Rp35.000,-", "35000", "IDR"], ["Rp 149 999", "149999", "IDR"], ["Rp 1 249 999", "1249999", "IDR"],
    ["Rp 50.000 200 pcs", "50000", "IDR"], ["Rp 50 2026", "50", "IDR"],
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
    expect(hideCardNumbers("4111111111111111")).toBe("**** 1111");
    expect(hideCardNumbers("Amex 3782 822463 10005")).toBe("Amex **** 0005");
    expect(hideCardNumbers("Order 4111-1111-1111-11113")).toBe("Order 4111-1111-1111-11113");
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
