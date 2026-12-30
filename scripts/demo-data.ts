// Creates a demo user with made-up transactions and receipts: npm run db:demo
// Run it again to start fresh. It only deletes and creates the demo user, never other users.
import { db } from "../src/config/db.js";
import { env } from "../src/config/env.js";
import type { Category, Prisma } from "../src/generated/prisma/client.js";
import { createToken } from "../src/services/authService.js";

const DEMO_GOOGLE_ID = "demo-user"; // real Google IDs are numbers, so this is never a real person
const MONTHS = 6;

type Row = [day: number, merchant: string, amount: number, category: Category, description?: string];

// Repeats every month. Amounts change a little per month; prices in FIXED do not.
const FIXED: Row[] = [
  [1, "PT Maju Bersama", 8_500_000, "INCOME", "Monthly salary"],
  [2, "Kos Melati", 1_750_000, "BILLS_UTILITIES", "Room rent"],
  [5, "Netflix", 65_000, "ENTERTAINMENT", "Monthly subscription"],
  [8, "IndiHome", 330_000, "BILLS_UTILITIES", "Internet"],
  [10, "Bank Jago", 1_000_000, "TRANSFER", "To my savings account"],
  [15, "Spotify", 54_990, "ENTERTAINMENT", "Monthly subscription"],
];
const CHANGING: Row[] = [
  [2, "GoPay", 300_000, "TOP_UP"],
  [3, "Indomaret", 87_500, "SHOPPING", "Soap, snacks, and drinks"],
  [4, "Kopi Kenangan", 38_000, "FOOD_BEVERAGE"],
  [6, "Grab", 27_500, "TRANSPORTATION", "To campus"],
  [7, "Warung Bu Siti", 32_000, "FOOD_BEVERAGE", "Lunch"],
  [9, "PLN", 215_000, "BILLS_UTILITIES", "Electricity"],
  [11, "Starbucks", 62_000, "FOOD_BEVERAGE", "Study with friends"],
  [12, "Shell", 150_000, "TRANSPORTATION", "Fuel"],
  [14, "GoFood", 74_500, "FOOD_BEVERAGE", "Dinner"],
  [17, "Tokopedia", 245_000, "SHOPPING", "Headphones"],
  [18, "KRL Commuter Line", 16_000, "TRANSPORTATION"],
  [20, "Superindo", 312_000, "FOOD_BEVERAGE", "Weekly groceries"],
  [21, "GoPay", 200_000, "TOP_UP"],
  [22, "Gramedia", 128_000, "EDUCATION", "Textbook"],
  [23, "Cinema XXI", 100_000, "ENTERTAINMENT", "Movie tickets"],
  [25, "Apotek K-24", 68_000, "HEALTHCARE", "Vitamins"],
  [27, "Gojek", 24_000, "TRANSPORTATION"],
];
// Only once: [months ago, row]
const SPECIAL: [number, Row][] = [
  [5, [16, "Dicoding", 450_000, "EDUCATION", "Online course"]],
  [4, [13, "Klinik Sehat", 275_000, "HEALTHCARE", "Dentist"]],
  [3, [19, "Uniqlo", 599_000, "SHOPPING", "Jacket"]],
  [2, [24, "Traveloka", 1_240_000, "TRAVEL", "Hotel in Bandung"]],
  [1, [26, "Budi Santoso", 350_000, "INCOME", "Paid back for dinner"]],
  [0, [6, "KAI Access", 410_000, "TRAVEL", "Train to Yogyakarta"]],
  [0, [19, "Rina Wijaya", 150_000, "OTHER", "Birthday gift"]],
];

const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date());
const [year, month] = today.split("-").map(Number);
const dateOf = (monthsAgo: number, day: number) => new Date(Date.UTC(year, month - 1 - monthsAgo, day));
const daysAgo = (days: number) => new Date(new Date(today).getTime() - days * 86_400_000);

function makeTransactions(userId: string) {
  const rows: Prisma.TransactionCreateManyInput[] = [];
  for (let monthsAgo = 0; monthsAgo < MONTHS; monthsAgo++) {
    const add = ([day, merchant, amount, category, description]: Row, index = 0) => {
      const date = dateOf(monthsAgo, day);
      if (date > new Date(today)) return; // nothing in the future
      rows.push({ userId, merchant, amount, category, description, date, source: index % 4 === 1 ? "EMAIL" : "MANUAL" });
    };
    FIXED.forEach((row) => add(row));
    CHANGING.forEach(([day, merchant, amount, category, description], index) => {
      // Between 80% and 120%, always the same for the same month, rounded to Rp 500.
      const change = 0.8 + (((monthsAgo + 1) * 7 + index * 5) % 9) * 0.05;
      const changed = category === "TOP_UP" ? amount : Math.round((amount * change) / 500) * 500;
      add([day, merchant, changed, category, description], index);
    });
    SPECIAL.filter(([ago]) => ago === monthsAgo).forEach(([, row]) => add(row));
  }
  return rows;
}

type ReceiptData = Omit<
  Prisma.ImportedReceiptUncheckedCreateInput,
  "userId" | "gmailAddress" | "gmailMessageId" | "receivedAt"
>;

function makeReceipts(duplicateTransactionId: string, confirmedTransactionId: string): [number, ReceiptData][] {
  const base = { currency: "IDR", category: "FOOD_BEVERAGE" as Category };
  return [
    // Everything found: ready to confirm.
    [1, { ...base, sender: "GrabFood <no-reply@grab.example>", subject: "Your GrabFood e-receipt", merchant: "Bakso Pak Kumis", amount: 58_500, date: daysAgo(1), description: "GrabFood order", transactionRef: "GF-DEMO-1042", paymentMethod: "OVO", items: [{ name: "Bakso urat", quantity: 2, price: 22_000 }, { name: "Es teh", quantity: 2, price: 5_000 }, { name: "Delivery", quantity: 1, price: 4_500 }] }],
    // Looks the same as a saved transaction.
    [2, { ...base, sender: "Kopi Demo <hello@kopi.example>", subject: "Thank you for your order", merchant: "Kopi Demo", amount: 42_000, date: daysAgo(2), flags: ["POSSIBLE_DUPLICATE"], duplicateTransactionId }],
    // Another currency: needs the amount in rupiah.
    [3, { ...base, sender: "GitHub <noreply@github.example>", subject: "Payment receipt", merchant: "GitHub", amount: 10, currency: "USD", date: daysAgo(3), category: "EDUCATION", description: "Monthly plan" }],
    // Missing or unclear details.
    [4, { ...base, sender: "Toko Makmur <kasir@tokomakmur.example>", subject: "Struk belanja Anda", merchant: "Toko Makmur", amount: null, currency: null, date: daysAgo(4), category: "OTHER", flags: ["MISSING_AMOUNT", "MISSING_CURRENCY", "DETAILS_IN_ATTACHMENT", "MERCHANT_FROM_SENDER", "UNCERTAIN_CATEGORY"] }],
    [6, { ...base, sender: "Tiket Demo <info@tiket.example>", subject: "E-ticket and receipt", merchant: "Tiket Demo", amount: 525_000, date: daysAgo(6), category: "TRAVEL", flags: ["AMBIGUOUS_TOTAL", "AMBIGUOUS_DATE"] }],
    // Already reviewed, or skipped.
    [9, { ...base, sender: "Toko Buku Demo <halo@buku.example>", subject: "Your invoice", merchant: "Toko Buku Demo", amount: 96_000, date: daysAgo(9), category: "EDUCATION", status: "CONFIRMED", transactionId: confirmedTransactionId }],
    [12, { ...base, sender: "Promo Shop <promo@shop.example>", subject: "Your order", merchant: "Promo Shop", amount: 199_000, date: daysAgo(12), category: "SHOPPING", status: "REJECTED" }],
    [14, { ...base, sender: "Toko Online <cs@toko.example>", subject: "Your refund is complete", merchant: "Toko Online", amount: 120_000, date: daysAgo(14), category: "SHOPPING", status: "SKIPPED", skipReason: "REFUND" }],
  ];
}

async function createDemoData() {
  // All or nothing: if something fails, the old demo user stays as it was.
  return db.$transaction(async (tx) => {
    await tx.user.deleteMany({ where: { googleId: DEMO_GOOGLE_ID } }); // also deletes its data
    const user = await tx.user.create({
      data: { googleId: DEMO_GOOGLE_ID, email: "demo@outflow.example", name: "Demo User" },
    });
    await tx.transaction.createMany({ data: makeTransactions(user.id) });
    const duplicate = await tx.transaction.create({
      data: { userId: user.id, merchant: "Kopi Demo", amount: 42_000, date: daysAgo(2), category: "FOOD_BEVERAGE" },
    });
    const confirmed = await tx.transaction.create({
      data: { userId: user.id, merchant: "Toko Buku Demo", amount: 96_000, date: daysAgo(9), category: "EDUCATION", source: "EMAIL" },
    });
    await tx.importedReceipt.createMany({
      data: makeReceipts(duplicate.id, confirmed.id).map(([days, receipt], index) => ({
        ...receipt,
        userId: user.id,
        gmailAddress: "demo@outflow.example",
        gmailMessageId: `demo-${index}`,
        receivedAt: new Date(daysAgo(days).getTime() + 3 * 3_600_000), // 10:00 in Jakarta
      })),
    });
    return user;
  });
}

if (env.NODE_ENV === "production") {
  console.error("Stopped: demo data is only for development.");
  process.exit(1);
}

const user = await createDemoData();
const where = { userId: user.id };
console.log(`Demo user ready: ${await db.transaction.count({ where })} transactions, ${await db.importedReceipt.count({ where })} receipts.

To open it:
1. Open ${env.FRONTEND_URL} in a private (Incognito) window.
2. Press F12 and open "Console". If the browser asks, type: allow pasting
3. Paste this line and press Enter. It works for 7 days:

localStorage.setItem("outflow-token", "${createToken(user.id)}"); location.href = "/dashboard"
`);
await db.$disconnect();
