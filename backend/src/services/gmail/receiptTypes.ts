import type { Category } from "../../generated/prisma/client.js";
import type { DecodedEmail } from "./decodeMessage.js";

export type ReceiptItem = { name: string; quantity: number; price: number | null };

export type ReviewFlag =
  | "MISSING_AMOUNT"
  | "AMBIGUOUS_TOTAL"
  | "MISSING_CURRENCY"
  | "AMBIGUOUS_CURRENCY"
  | "AMBIGUOUS_DATE"
  | "DATE_FROM_EMAIL"
  | "MERCHANT_FROM_SENDER"
  | "UNCERTAIN_CATEGORY"
  | "DETAILS_IN_ATTACHMENT"
  | "POSSIBLE_DUPLICATE";

export type SkipReason =
  | "REFUND"
  | "CANCELLED"
  | "PAYMENT_FAILED"
  | "PAYMENT_PENDING"
  | "SHIPPING_UPDATE"
  | "PROMOTION"
  | "NO_TOTAL"
  | "ALREADY_IMPORTED" // every expense of this statement was in an earlier one
  | "NO_EXPENSES" // a statement with only money in
  | "NOT_AN_EXPENSE"; // a top-up or cashback that an older version imported from a statement

// What an extractor finds. null means "not found": an extractor must never guess.
export type ExtractedReceipt = {
  merchant: string | null;
  description: string | null;
  amount: string | null; // decimal text such as "35.5", never a float
  currency: string | null;
  date: string | null; // "YYYY-MM-DD"
  category: Category | null;
  transactionRef: string | null;
  paymentMethod: string | null;
  items: ReceiptItem[] | null;
  flags: ReviewFlag[]; // only the "AMBIGUOUS" ones; validateReceipt adds the rest
  skipReason: SkipReason | null; // set when this is clearly not a completed purchase
};

// Replace the rules with another extractor, such as an AI model, by implementing this.
export interface ReceiptExtractor {
  extract(email: DecodedEmail): Promise<ExtractedReceipt>;
}
