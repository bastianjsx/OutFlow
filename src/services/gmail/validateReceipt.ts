import { z } from "zod";
import type { Category } from "../../generated/prisma/client.js";
import { Category as Categories } from "../../generated/prisma/enums.js";
import type { DecodedEmail } from "./decodeMessage.js";
import type { ExtractedReceipt, ReceiptItem, ReviewFlag, SkipReason } from "./receiptTypes.js";

export type ReceiptDraft = {
  merchant: string;
  description: string | null;
  amount: string | null;
  currency: string | null;
  date: string;
  category: Category;
  transactionRef: string | null;
  paymentMethod: string | null;
  items: ReceiptItem[] | null;
  flags: ReviewFlag[];
  skipReason: SkipReason | null;
};

const CURRENCY_CODES = new Set(Intl.supportedValuesOf("currency"));
export const isCurrencyCode = (code: string) => CURRENCY_CODES.has(code);

// A field that breaks a rule becomes null. The extractor may be replaced, so check everything.
const text = (max: number) =>
  z
    .string()
    .transform((value) => hideCardNumbers(value).trim().slice(0, max) || null)
    .nullable()
    .catch(null);

const schema = z.object({
  merchant: text(200),
  description: text(1000),
  amount: z
    .string()
    .regex(/^\d{1,15}(\.\d{1,3})?$/)
    .refine((value) => Number(value) > 0)
    .nullable()
    .catch(null),
  currency: z.string().refine(isCurrencyCode).nullable().catch(null),
  date: z.iso.date().nullable().catch(null),
  category: z.enum(Categories).nullable().catch(null),
  transactionRef: text(100),
  paymentMethod: text(100),
  items: z
    .array(
      z.object({
        name: z.string().transform((value) => hideCardNumbers(value).slice(0, 200)),
        quantity: z.number().positive(),
        price: z.number().nonnegative().nullable(),
      }),
    )
    .nullable()
    .catch(null),
});

export function validateReceipt(extracted: ExtractedReceipt, email: DecodedEmail): ReceiptDraft {
  const fields = schema.parse(extracted);
  const receivedDate = toJakartaDate(email.receivedAt);
  const flags = new Set<ReviewFlag>();

  if (extracted.flags.includes("AMBIGUOUS_TOTAL")) flags.add("AMBIGUOUS_TOTAL");
  else if (!fields.amount) flags.add("MISSING_AMOUNT");

  if (extracted.flags.includes("AMBIGUOUS_CURRENCY")) flags.add("AMBIGUOUS_CURRENCY");
  else if (!fields.currency) flags.add("MISSING_CURRENCY");

  if (!fields.date) flags.add("DATE_FROM_EMAIL");
  // A receipt from the future is probably another date, such as a delivery date.
  else if (extracted.flags.includes("AMBIGUOUS_DATE") || daysAfter(fields.date, receivedDate) > 1) {
    flags.add("AMBIGUOUS_DATE");
  }

  if (!fields.merchant) flags.add("MERCHANT_FROM_SENDER");
  if (!fields.category) flags.add("UNCERTAIN_CATEGORY");
  if (!fields.amount && email.hasReceiptAttachment) flags.add("DETAILS_IN_ATTACHMENT");

  return {
    ...fields,
    merchant: fields.merchant ?? (email.senderName || email.senderAddress || "Unknown").slice(0, 200),
    date: fields.date ?? receivedDate,
    category: fields.category ?? "OTHER",
    flags: [...flags],
    skipReason: extracted.skipReason,
  };
}

function toJakartaDate(date: Date) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(date);
}

function daysAfter(date: string, other: string) {
  return (new Date(date).getTime() - new Date(other).getTime()) / 86_400_000;
}

// 13 to 19 digits together, or in the groups printed on a card: 4-4-4-4 or 4-6-5.
const CARD_NUMBER =
  /(?<!\d|\d[ -])(?:\d{13,19}|\d{4}([ -])\d{4}\1\d{4}\1\d{4}|\d{4}([ -])\d{6}\2\d{5})(?![ -]?\d)/g;

// Replaces card numbers with the last four digits. Order numbers can be just as long,
// so only change numbers that pass the check that all real card numbers pass (Luhn).
export function hideCardNumbers(value: string) {
  return value.replace(CARD_NUMBER, (match) => {
    const digits = match.replace(/\D/g, "");
    return isCardNumber(digits) ? `**** ${digits.slice(-4)}` : match;
  });
}

function isCardNumber(digits: string) {
  const sum = [...digits].reverse().reduce((total, digit, index) => {
    const value = Number(digit) * (index % 2 === 1 ? 2 : 1);
    return total + (value > 9 ? value - 9 : value);
  }, 0);
  return sum % 10 === 0;
}
