import { env } from "./env.js";

export const GMAIL_SCOPE = "https://www.googleapis.com/auth/gmail.readonly";

// Finds emails that are probably receipts. Uses the same rules as the Gmail search box.
export const RECEIPT_QUERY =
  'subject:(receipt OR invoice OR "order confirmation" OR "payment confirmation" OR struk OR "bukti pembayaran" OR "konfirmasi pembayaran")';

export const gmailConfig = {
  firstSyncDays: env.GMAIL_SYNC_DAYS,
  maxMessagesPerSync: env.GMAIL_SYNC_MAX_MESSAGES,
  // Google allows 6,000 units per user per minute and one full message costs 60,
  // so at most 100 messages per minute. 650 ms keeps us just below that.
  messageDelayMs: 650,
  retryBaseMs: 1000,
  maxTries: 6,
  requestTimeoutMs: 30_000,
};

// Tests point these at a fake Google server.
export const googleUrls = {
  token: "https://oauth2.googleapis.com/token",
  revoke: "https://oauth2.googleapis.com/revoke",
  api: "https://gmail.googleapis.com/",
};
