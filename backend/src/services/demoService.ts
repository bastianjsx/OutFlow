// "Try the demo": every visitor gets an own temporary user with made-up data.
import { randomUUID } from "node:crypto";
import { db } from "../config/db.js";
import type { Category, Prisma, User } from "../generated/prisma/client.js";
import { AppError } from "../middleware/errorHandler.js";
import { createToken, toUserResponse } from "./authService.js";

const DEMO_PREFIX = "demo-"; // real Google IDs are numbers, so this is never a real person
const DEMO_LIFETIME_MS = 86_400_000; // one day
const MAX_DEMO_USERS = 100; // keeps a stranger from filling the database
const MONTHS = 12;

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
  [3, "Indomaret", 87_500, "GROCERIES", "Soap, snacks, and drinks"],
  [4, "Kopi Kenangan", 38_000, "FOOD_BEVERAGE"],
  [6, "Grab", 27_500, "TRANSPORTATION", "To campus"],
  [7, "Warung Bu Siti", 32_000, "FOOD_BEVERAGE", "Lunch"],
  [9, "PLN", 215_000, "BILLS_UTILITIES", "Electricity"],
  [11, "Starbucks", 62_000, "FOOD_BEVERAGE", "Study with friends"],
  [12, "Shell", 150_000, "TRANSPORTATION", "Fuel"],
  [14, "GoFood", 74_500, "FOOD_BEVERAGE", "Dinner"],
  [17, "Tokopedia", 245_000, "SHOPPING", "Headphones"],
  [18, "KRL Commuter Line", 16_000, "TRANSPORTATION"],
  [20, "Superindo", 312_000, "GROCERIES", "Weekly groceries"],
  [21, "GoPay", 200_000, "TOP_UP"],
  [22, "Gramedia", 128_000, "EDUCATION", "Textbook"],
  [23, "Cinema XXI", 100_000, "ENTERTAINMENT", "Movie tickets"],
  [25, "Apotek K-24", 68_000, "HEALTHCARE", "Vitamins"],
  [27, "Gojek", 24_000, "TRANSPORTATION"],
  [5, "Telkomsel", 100_000, "BILLS_UTILITIES", "Phone data"],
  [8, "Laundry Kilat", 45_000, "OTHER", "Weekly laundry"],
  [10, "Alfamart", 56_500, "GROCERIES", "Toothpaste and tissues"],
  [13, "Shopee", 135_000, "SHOPPING", "Phone case"],
  [16, "Superindo", 187_000, "GROCERIES", "Groceries"],
  [19, "Fotokopi Jaya", 18_500, "EDUCATION", "Print assignment"],
  [22, "Laundry Kilat", 45_000, "OTHER", "Weekly laundry"],
  [24, "Pizza Hut", 142_000, "FOOD_BEVERAGE", "Dinner with friends"],
  [26, "Indomaret", 64_000, "GROCERIES", "Snacks"],
  [28, "Futsal Center", 40_000, "ENTERTAINMENT", "Share of the field"],
];
// Small daily purchases. Which one it is depends on the date, so it looks random but never changes.
const MEALS: [string, number, string][] = [
  ["Warung Bu Siti", 22_000, "Lunch"],
  ["Kantin Kampus", 18_000, "Lunch"],
  ["Bakso Pak Kumis", 25_000, "Dinner"],
  ["Nasi Padang Sederhana", 32_000, "Lunch"],
  ["Kopi Kenangan", 24_000, "Coffee"],
  ["Ayam Geprek Juara", 27_000, "Dinner"],
  ["Mie Ayam Mas Joko", 20_000, "Dinner"],
];
const RIDES: [string, number, string][] = [
  ["Gojek", 14_000, "To campus"],
  ["Grab", 16_000, "Back home"],
  ["TransJakarta", 3_500, "Bus"],
  ["KRL Commuter Line", 5_000, "Train"],
  ["Parkir Kampus", 4_000, "Parking"],
];
// Only once: [months ago, row]
const SPECIAL: [number, Row][] = [
  [5, [16, "Dicoding", 450_000, "EDUCATION", "Online course"]],
  [4, [13, "Klinik Sehat", 275_000, "HEALTHCARE", "Dentist"]],
  [3, [19, "Uniqlo", 599_000, "LIFESTYLE", "Jacket"]],
  [2, [24, "Traveloka", 1_240_000, "TRAVEL", "Hotel in Bandung"]],
  [1, [26, "Budi Santoso", 350_000, "INCOME", "Paid back for dinner"]],
  [11, [14, "Erigo", 289_000, "LIFESTYLE", "Hoodie"]],
  [10, [9, "Universitas Demo", 2_500_000, "EDUCATION", "Tuition payment"]],
  [9, [21, "Freelance Project", 1_500_000, "INCOME", "Logo design"]],
  [8, [17, "Airbnb", 980_000, "TRAVEL", "Weekend in Malang"]],
  [7, [12, "RS Harapan", 420_000, "HEALTHCARE", "Checkup"]],
  [6, [23, "Informa", 375_000, "LIFESTYLE", "Desk lamp and chair pad"]],
  [4, [20, "Freelance Project", 2_000_000, "INCOME", "Website for a cafe"]],
  [3, [8, "Konser Demo", 550_000, "ENTERTAINMENT", "Concert ticket"]],
  [1, [15, "Eiger", 465_000, "LIFESTYLE", "Backpack"]],
  [0, [11, "Freelance Project", 1_250_000, "INCOME", "Poster design"]],
  [0, [6, "KAI Access", 410_000, "TRAVEL", "Train to Yogyakarta"]],
  [0, [19, "Rina Wijaya", 150_000, "OTHER", "Birthday gift"]],
];

// Calculated for every demo, because the server can run for many days.
function createCalendar() {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date());
  const [year, month] = today.split("-").map(Number);
  return {
    today: new Date(today),
    dateOf: (monthsAgo: number, day: number) => new Date(Date.UTC(year, month - 1 - monthsAgo, day)),
    daysAgo: (days: number) => new Date(new Date(today).getTime() - days * 86_400_000),
  };
}
type Calendar = ReturnType<typeof createCalendar>;

function makeTransactions(userId: string, { today, dateOf }: Calendar) {
  const rows: Prisma.TransactionCreateManyInput[] = [];
  for (let monthsAgo = 0; monthsAgo < MONTHS; monthsAgo++) {
    const add = ([day, merchant, amount, category, description]: Row, index = 0) => {
      const paymentMethod = category === "TRANSPORTATION" ? "GoPay" : category === "FOOD_BEVERAGE" ? "OVO" : "BCA";
      const date = dateOf(monthsAgo, day);
      if (date > today) return; // nothing in the future
      rows.push({ userId, merchant, amount, category, description, date, paymentMethod, source: index % 4 === 1 ? "EMAIL" : "MANUAL" });
    };
    FIXED.forEach((row) => add(row));
    CHANGING.forEach(([day, merchant, amount, category, description], index) => {
      // Between 80% and 120%, always the same for the same month, rounded to Rp 500.
      const change = 0.8 + (((monthsAgo + 1) * 7 + index * 5) % 9) * 0.05;
      const changed = category === "TOP_UP" ? amount : Math.round((amount * change) / 500) * 500;
      add([day, merchant, changed, category, description], index);
    });
    const daysInMonth = dateOf(monthsAgo - 1, 0).getUTCDate();
    for (let day = 1; day <= daysInMonth; day++) {
      const seed = day * 5 + monthsAgo * 3;
      const [place, price, note] = MEALS[seed % MEALS.length];
      add([day, place, price + (seed % 4) * 2_500, "FOOD_BEVERAGE", note]);
      const isWeekend = [0, 6].includes(dateOf(monthsAgo, day).getUTCDay());
      const [ride, fare, reason] = RIDES[seed % RIDES.length];
      if (!isWeekend) add([day, ride, fare, "TRANSPORTATION", reason]);
    }
    SPECIAL.filter(([ago]) => ago === monthsAgo).forEach(([, row]) => add(row));
  }
  return rows;
}

type ReceiptData = Omit<
  Prisma.ImportedReceiptUncheckedCreateInput,
  "userId" | "gmailAddress" | "gmailMessageId" | "receivedAt"
>;

function makeReceipts(
  duplicateTransactionId: string,
  confirmedTransactionId: string,
  { daysAgo }: Calendar,
): [number, ReceiptData][] {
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
    [2, { ...base, sender: "Shopee Demo <no-reply@shopee.example>", subject: "Order confirmation", merchant: "Shopee", amount: 164_000, date: daysAgo(2), category: "SHOPPING", transactionRef: "SP-DEMO-7781", items: [{ name: "USB cable", quantity: 2, price: 32_000 }, { name: "Mouse pad", quantity: 1, price: 100_000 }] }],
    [5, { ...base, sender: "Spotify Demo <no-reply@spotify.example>", subject: "Your Spotify receipt", merchant: "Spotify", amount: 54_990, date: daysAgo(5), category: "ENTERTAINMENT", description: "Monthly subscription", paymentMethod: "GoPay" }],
    [5, { ...base, sender: "Figma <billing@figma.example>", subject: "Invoice from Figma", merchant: "Figma", amount: 15, currency: "USD", date: daysAgo(5), category: "EDUCATION", description: "Design tool" }],
    [7, { ...base, sender: "Apotek Demo <struk@apotek.example>", subject: "Struk pembelian", merchant: "Apotek Demo", amount: 83_500, date: daysAgo(7), category: "HEALTHCARE" }],
    [8, { ...base, sender: "Listrik Demo <info@listrik.example>", subject: "Bukti pembayaran", merchant: "PLN", amount: 203_000, date: daysAgo(8), category: "BILLS_UTILITIES", flags: ["DATE_FROM_EMAIL"] }],
    [10, { ...base, sender: "Cinema Demo <tiket@cinema.example>", subject: "Your movie tickets - receipt", merchant: "Cinema XXI", amount: 110_000, date: daysAgo(10), category: "ENTERTAINMENT" }],
    [11, { ...base, sender: "Kedai Senja <halo@senja.example>", subject: "Receipt", merchant: "Kedai Senja", amount: 47_000, date: daysAgo(11), category: "OTHER", flags: ["UNCERTAIN_CATEGORY"] }],
    // Already reviewed, or skipped.
    [9, { ...base, sender: "Toko Buku Demo <halo@buku.example>", subject: "Your invoice", merchant: "Toko Buku Demo", amount: 96_000, date: daysAgo(9), category: "EDUCATION", status: "CONFIRMED", transactionId: confirmedTransactionId }],
    [12, { ...base, sender: "Promo Shop <promo@shop.example>", subject: "Your order", merchant: "Promo Shop", amount: 199_000, date: daysAgo(12), category: "SHOPPING", status: "REJECTED" }],
    [14, { ...base, sender: "Toko Online <cs@toko.example>", subject: "Your refund is complete", merchant: "Toko Online", amount: 120_000, date: daysAgo(14), category: "SHOPPING", status: "SKIPPED", skipReason: "REFUND" }],
    [16, { ...base, sender: "Flash Sale <promo@sale.example>", subject: "Your invoice is waiting", merchant: "Flash Sale", amount: 75_000, date: daysAgo(16), category: "SHOPPING", status: "REJECTED" }],
  ];
}

export const isDemoUser = (user: User) => user.googleId.startsWith(DEMO_PREFIX);

export async function signInToDemo() {
  const isDemo = { googleId: { startsWith: DEMO_PREFIX } };
  const oldest = new Date(Date.now() - DEMO_LIFETIME_MS);
  await db.user.deleteMany({ where: { ...isDemo, createdAt: { lt: oldest } } }); // also deletes their data
  if ((await db.user.count({ where: isDemo })) >= MAX_DEMO_USERS) {
    throw new AppError(429, "The demo is very busy today. Please try again later");
  }
  const user = await createDemoUser();
  return { token: createToken(user.id), user: toUserResponse(user) };
}

async function createDemoUser() {
  const calendar = createCalendar();
  const { daysAgo } = calendar;
  const googleId = DEMO_PREFIX + randomUUID().slice(0, 8);
  return db.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: { googleId, email: `${googleId}@outflow.example`, name: "Demo User" },
    });
    await tx.transaction.createMany({ data: makeTransactions(user.id, calendar) });
    const duplicate = await tx.transaction.create({
      data: { userId: user.id, merchant: "Kopi Demo", amount: 42_000, date: daysAgo(2), category: "FOOD_BEVERAGE" },
    });
    const confirmed = await tx.transaction.create({
      data: { userId: user.id, merchant: "Toko Buku Demo", amount: 96_000, date: daysAgo(9), category: "EDUCATION", source: "EMAIL" },
    });
    await tx.importedReceipt.createMany({
      data: makeReceipts(duplicate.id, confirmed.id, calendar).map(([days, receipt], index) => ({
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
