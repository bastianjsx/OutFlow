import { setTimeout as sleep } from "node:timers/promises";
import type { gmail_v1 } from "@googleapis/gmail";
import { waitUntil } from "@vercel/functions";
import { db } from "../../config/db.js";
import { gmailConfig, RECEIPT_QUERY } from "../../config/gmail.js";
import { Prisma, type Category, type GmailConnection, type GmailSync } from "../../generated/prisma/client.js";
import { AppError } from "../../middleware/errorHandler.js";
import { findChoice } from "./categoryChoices.js";
import { decodeMessage, type DecodedEmail } from "./decodeMessage.js";
import { findDuplicate } from "./duplicates.js";
import { ruleExtractor } from "./extractReceipt.js";
import { findStatementPdfs, readGopayStatement } from "./gopayStatement.js";
import { createGmailApi, getAttachment, getMessage, GmailError, listMessageIds, type GmailApi } from "./gmailClient.js";
import type { ExtractedReceipt, ReceiptExtractor } from "./receiptTypes.js";
import { decryptToken } from "./tokenCrypto.js";
import { hideCardNumbers, validateReceipt } from "./validateReceipt.js";

const ONE_DAY_MS = 86_400_000;
// Twice the normal time of the biggest sync, plus 5 minutes. After that it was surely interrupted.
const MAX_SYNC_MS = 300_000 + 2 * gmailConfig.maxMessagesPerSync * gmailConfig.messageDelayMs;
const MAX_FAILURES_IN_A_ROW = 3; // then Google is probably down, so stop

// To use another extractor, change this line.
const extractor: ReceiptExtractor = ruleExtractor;

const EDIT_MARGIN_MS = 5000; // saving a new receipt sets both of its times almost together

// "new" looks for new emails. "again" reads emails of saved receipts once more, which helps
// after the reading rules have changed.
type SyncMode = "new" | "again";

export async function startSync(userId: string, mode: SyncMode = "new") {
  await failOldSyncs(userId);
  const { sync, connection } = await db.$transaction(async (tx) => {
    // Lock the connection, so two requests at the same moment cannot both start a sync.
    await tx.$queryRaw`SELECT id FROM "GmailConnection" WHERE "userId" = ${userId} FOR UPDATE`;
    const connection = await tx.gmailConnection.findUnique({ where: { userId } });
    if (!connection) throw new AppError(409, "Connect Gmail first");
    if (connection.status === "NEEDS_RECONNECT") {
      throw new AppError(409, "Gmail access has expired. Connect Gmail again");
    }
    if (await tx.gmailSync.findFirst({ where: { userId, status: "RUNNING" } })) {
      throw new AppError(409, "A sync is already running");
    }
    return { sync: await tx.gmailSync.create({ data: { userId } }), connection };
  });

  // Continues after the response. Vercel stops a function early unless we ask it to wait.
  waitUntil(runSync(sync, connection, mode));
  return toSyncResponse(sync);
}

// For the daily automatic sync. Returns how many syncs were started.
export async function startAllSyncs() {
  const connections = await db.gmailConnection.findMany({
    where: { status: "CONNECTED" },
    select: { userId: true },
  });
  let started = 0;
  for (const { userId } of connections) {
    try {
      await startSync(userId);
      started++;
    } catch (error) {
      // AppError: already running or just disconnected. One problem must not stop the others.
      if (!(error instanceof AppError)) {
        console.error("Automatic sync did not start:", error instanceof Error ? error.name : "");
      }
    }
  }
  return started;
}

export async function getLatestSync(userId: string) {
  await failOldSyncs(userId);
  const sync = await db.gmailSync.findFirst({ where: { userId }, orderBy: { startedAt: "desc" } });
  return sync && toSyncResponse(sync);
}

// Called when our own server starts. Nothing can be running yet, so these were interrupted.
export async function failInterruptedSyncs() {
  await failSyncs({});
}

// Vercel runs several copies without a clear start, so there only the age shows an interrupted sync.
async function failOldSyncs(userId: string) {
  await failSyncs({ userId, startedAt: { lt: new Date(Date.now() - MAX_SYNC_MS) } });
}

async function failSyncs(where: Prisma.GmailSyncWhereInput) {
  await db.gmailSync.updateMany({
    where: { ...where, status: "RUNNING" },
    data: { status: "FAILED", errorCode: "SERVER_RESTARTED", finishedAt: new Date() },
  });
}

class SyncStopped extends Error {
  constructor(public code: string) {
    super(code);
  }
}

// Never throws, because nobody waits for it.
async function runSync(sync: GmailSync, connection: GmailConnection, mode: SyncMode) {
  let result: Prisma.GmailSyncUpdateInput;
  try {
    const { errorCode, isComplete } =
      mode === "new" ? await importMessages(sync, connection) : await readAgain(sync, connection);
    // Move the start point only when everything was read, so no email is missed.
    if (isComplete && mode === "new") {
      await db.gmailConnection.updateMany({
        where: { id: connection.id, connectedAt: connection.connectedAt },
        data: { lastSyncedAt: sync.startedAt },
      });
    }
    result = { status: "COMPLETED", errorCode };
  } catch (error) {
    const code = error instanceof GmailError || error instanceof SyncStopped ? error.code : "UNEXPECTED";
    console.error("Gmail sync failed:", sync.id, code, error instanceof Error ? error.name : "");
    result = { status: "FAILED", errorCode: code };
    if (code === "NEEDS_RECONNECT") await markNeedsReconnect(connection).catch(() => {});
  }

  try {
    await db.gmailSync.updateMany({ where: { id: sync.id }, data: { ...result, finishedAt: new Date() } });
  } catch {
    console.error("Could not save the end of Gmail sync:", sync.id);
  }
}

async function markNeedsReconnect(connection: GmailConnection) {
  await db.gmailConnection.updateMany({
    where: { id: connection.id, connectedAt: connection.connectedAt },
    data: { status: "NEEDS_RECONNECT" },
  });
}

async function importMessages(sync: GmailSync, connection: GmailConnection) {
  const { userId, email: gmailAddress } = connection;
  const gmail = createGmailApi(decryptToken(connection.encryptedRefreshToken, userId));

  // Use seconds instead of a date, because Gmail reads dates in Pacific time.
  const startPoint = connection.lastSyncedAt
    ? connection.lastSyncedAt.getTime() - ONE_DAY_MS
    : sync.startedAt.getTime() - gmailConfig.firstSyncDays * ONE_DAY_MS;
  const query = `${RECEIPT_QUERY} after:${Math.floor(startPoint / 1000)}`;

  let remaining = gmailConfig.maxMessagesPerSync;
  let hasUnreadMessages = false;
  const readEach = createReader(sync, connection);
  let pageToken: string | undefined;

  do {
    const page = await listMessageIds(gmail, query, pageToken);
    const newIds = await removeSavedIds(userId, gmailAddress, page.ids);
    const ids = newIds.slice(0, remaining);
    remaining -= ids.length;
    await count(sync, "foundCount", ids.length);

    if (await readEach(ids, (id) => importMessage(gmail, userId, gmailAddress, id))) {
      hasUnreadMessages = true;
    }

    pageToken = page.nextPageToken;
    // More emails are waiting. The next sync skips the saved ones and continues.
    if (newIds.length > ids.length || (remaining === 0 && pageToken)) {
      return { errorCode: "LIMIT_REACHED", isComplete: false };
    }
  } while (pageToken);

  return { errorCode: hasUnreadMessages ? "SOME_MESSAGES_NOT_READ" : null, isComplete: !hasUnreadMessages };
}

// Reads emails again. Corrects the receipts that wait, and the category of confirmed ones.
// Never adds or deletes a receipt.
async function readAgain(sync: GmailSync, connection: GmailConnection) {
  const { userId, email: gmailAddress } = connection;
  const gmail = createGmailApi(decryptToken(connection.encryptedRefreshToken, userId));

  const [waiting, confirmed, readBefore] = await Promise.all([
    findWaiting(userId, gmailAddress),
    findConfirmedToCheck(userId, gmailAddress),
    findStartOfReadAgain(sync),
  ]);
  const receipts = [
    ...waiting.map((receipt) => ({ ...receipt, isConfirmed: false as const, lastReadAt: receipt.createdAt })),
    ...confirmed.map((receipt) => ({ ...receipt, isConfirmed: true as const, lastReadAt: receipt.updatedAt })),
  ]
    .filter(({ lastReadAt }) => lastReadAt < readBefore)
    .sort((one, other) => one.lastReadAt.getTime() - other.lastReadAt.getTime());
  const now = receipts.slice(0, gmailConfig.maxMessagesPerSync);
  await count(sync, "foundCount", now.length);

  const notReadYet = new Set(receipts.filter((item) => !item.isConfirmed).map((item) => item.id));
  const hasUnreadMessages = await createReader(sync, connection)(now, (receipt) => {
    if (receipt.isConfirmed) return updateConfirmedCategory(gmail, receipt);
    notReadYet.delete(receipt.id);
    // Of two similar receipts only the second one gets a warning, the same as in a first import.
    return updateFromMessage(gmail, userId, receipt, [...notReadYet]);
  });

  if (receipts.length > now.length) return { errorCode: READ_AGAIN_LIMIT, isComplete: false };
  return { errorCode: hasUnreadMessages ? "SOME_MESSAGES_NOT_READ" : null, isComplete: !hasUnreadMessages };
}

const READ_AGAIN_LIMIT = "READ_AGAIN_LIMIT_REACHED";

// When the last times stopped at the limit, this one continues with what they did not read.
async function findStartOfReadAgain(sync: GmailSync) {
  const earlier = await db.gmailSync.findMany({
    where: { userId: sync.userId, startedAt: { lt: sync.startedAt } },
    orderBy: { startedAt: "desc" },
    take: 50,
  });
  const end = earlier.findIndex((item) => item.errorCode !== READ_AGAIN_LIMIT);
  return earlier.slice(0, end < 0 ? undefined : end).at(-1)?.startedAt ?? sync.startedAt;
}

async function findWaiting(userId: string, gmailAddress: string) {
  const receipts = await db.importedReceipt.findMany({
    // The email of a statement does not have the details of its rows.
    where: { userId, gmailAddress, status: "PENDING_REVIEW", statementLine: 0 },
    // Reading again renews createdAt.
    select: { id: true, gmailMessageId: true, createdAt: true, updatedAt: true },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
  // Keep what the user corrected by hand.
  return receipts.filter(
    ({ createdAt, updatedAt }) => updatedAt.getTime() - createdAt.getTime() < EDIT_MARGIN_MS,
  );
}

// The categories that were added later, under the category that their shops had before.
const NEWER_CATEGORIES: Partial<Record<Category, Category[]>> = {
  ENTERTAINMENT: ["STEAM"],
  SHOPPING: ["GROCERIES", "LIFESTYLE"],
};

// Only confirmed receipts whose category can be out of date. Any other category may be a choice
// of the user, so it stays.
async function findConfirmedToCheck(userId: string, gmailAddress: string) {
  const receipts = await db.importedReceipt.findMany({
    where: {
      userId,
      gmailAddress,
      status: "CONFIRMED",
      statementLine: 0,
      transactionId: { not: null },
      OR: [
        { category: "OTHER", flags: { has: "UNCERTAIN_CATEGORY" } },
        { category: { in: Object.keys(NEWER_CATEGORIES) as Category[] } },
      ],
    },
    select: {
      id: true, userId: true, gmailMessageId: true, updatedAt: true, category: true, flags: true,
      transactionId: true, transaction: { select: { category: true } },
    },
    orderBy: [{ updatedAt: "asc" }, { id: "asc" }],
  });
  // Different means: the user changed the category of the transaction.
  return receipts.filter((receipt) => receipt.transaction?.category === receipt.category);
}

// A statement gives many receipts, so it returns how many.
type ReadResult = Exclude<Counter, "foundCount"> | "TEMPORARY_FAILURE" | { imported: number };

// Reads emails one by one, below Google's limit. Returns true when some must be tried again later.
function createReader(sync: GmailSync, connection: GmailConnection) {
  let failuresInARow = 0;
  return async <T>(items: T[], read: (item: T) => Promise<ReadResult>) => {
    let hasUnreadMessages = false;
    for (const item of items) {
      await stopIfDisconnected(connection);
      const [result] = await Promise.all([read(item), sleep(gmailConfig.messageDelayMs)]);
      if (result === "TEMPORARY_FAILURE") {
        hasUnreadMessages = true;
        if (++failuresInARow >= MAX_FAILURES_IN_A_ROW) throw new SyncStopped("GOOGLE_UNAVAILABLE");
        await count(sync, "failedCount");
      } else {
        failuresInARow = 0;
        if (typeof result === "object") await count(sync, "importedCount", result.imported);
        else await count(sync, result);
      }
    }
    return hasUnreadMessages;
  };
}

type Counter = "foundCount" | "importedCount" | "skippedCount" | "failedCount";

async function count(sync: GmailSync, counter: Counter, amount = 1) {
  if (amount > 0) {
    await db.gmailSync.update({ where: { id: sync.id }, data: { [counter]: { increment: amount } } });
  }
}

async function removeSavedIds(userId: string, gmailAddress: string, ids: string[]) {
  const saved = await db.importedReceipt.findMany({
    where: { userId, gmailAddress, gmailMessageId: { in: ids } },
    select: { gmailMessageId: true },
  });
  const savedIds = new Set(saved.map((receipt) => receipt.gmailMessageId));
  return [...new Set(ids)].filter((id) => !savedIds.has(id));
}

async function stopIfDisconnected(connection: GmailConnection) {
  const isConnected = await db.gmailConnection.count({
    where: { id: connection.id, connectedAt: connection.connectedAt },
  });
  if (!isConnected) throw new SyncStopped("DISCONNECTED");
}

async function importMessage(
  gmail: GmailApi,
  userId: string,
  gmailAddress: string,
  id: string,
): Promise<ReadResult> {
  const message = await fetchMessage(gmail, id);
  if (typeof message === "string") return message;

  const key = { userId, gmailAddress, gmailMessageId: id };
  const pdfs = await fetchStatementPdfs(gmail, message);
  if (typeof pdfs === "string") return pdfs;

  try {
    const statements = (await Promise.all(pdfs.map(readGopayStatement))).filter((rows) => rows !== null);
    if (statements.length > 0) return await importStatement(message, key, statements.flat());

    const receipt = await readReceipt(message, { userId });
    await db.importedReceipt.create({ data: { ...key, ...receipt } });
    return receipt.status === "SKIPPED" ? "skippedCount" : "importedCount";
  } catch (error) {
    logUnreadable(id, error);
    const receivedAt = new Date(Number(message.internalDate) || Date.now());
    await db.importedReceipt.create({
      data: { ...key, sender: "", subject: "", receivedAt, status: "FAILED" },
    });
    return "failedCount";
  }
}

type MessageKey = { userId: string; gmailAddress: string; gmailMessageId: string };

async function importStatement(
  message: gmail_v1.Schema$Message,
  key: MessageKey,
  rows: ExtractedReceipt[],
): Promise<ReadResult> {
  const { userId } = key;
  const email = decodeMessage(message);
  const receipts = [];
  for (const [index, row] of rows.entries()) {
    const receipt = await toReceipt(row, email, { userId, statementLine: index + 1 });
    if (!(await isInEarlierStatement(userId, receipt))) {
      receipts.push({ ...key, ...receipt, statementLine: index + 1 });
    }
  }
  if (receipts.length === 0) {
    // Save the email itself, so the next sync does not read it again.
    const { sender, subject, receivedAt } = await readReceipt(message, { userId });
    const skipReason = rows.length > 0 ? "ALREADY_IMPORTED" : "NO_EXPENSES";
    await db.importedReceipt.create({
      data: { ...key, sender, subject, receivedAt, status: "SKIPPED", skipReason },
    });
    return "skippedCount";
  }
  // All rows or none: an email with one saved row counts as read.
  await db.importedReceipt.createMany({ data: receipts });
  return { imported: receipts.length };
}

// You can ask for the same period twice. The ID of GoPay shows that it is the same transaction,
// so it stays out, also when you rejected it.
async function isInEarlierStatement(
  userId: string,
  { transactionRef, amount, date }: { transactionRef: string | null; amount: Prisma.Decimal | null; date: Date },
) {
  if (!transactionRef) return false;
  const where = { userId, transactionRef, amount, date, statementLine: { gt: 0 } };
  return (await db.importedReceipt.count({ where })) > 0;
}

async function updateFromMessage(
  gmail: GmailApi,
  userId: string,
  { id, gmailMessageId, updatedAt }: { id: string; gmailMessageId: string; updatedAt: Date },
  ignoreIds: string[],
): Promise<ReadResult> {
  const message = await fetchMessage(gmail, gmailMessageId);
  if (typeof message === "string") return message;

  try {
    const receipt = await readReceipt(message, { userId, id, ignoreIds });
    // Changes nothing if the user reviewed or corrected the receipt in the meantime.
    // The new createdAt gives the user the full time again to review the new details.
    await db.importedReceipt.updateMany({
      where: { id, updatedAt, status: "PENDING_REVIEW" },
      data: { ...receipt, createdAt: new Date() },
    });
    return receipt.status === "SKIPPED" ? "skippedCount" : "importedCount";
  } catch (error) {
    logUnreadable(gmailMessageId, error);
    return "failedCount"; // the receipt stays as it was
  }
}

type ConfirmedReceipt = Awaited<ReturnType<typeof findConfirmedToCheck>>[number];

async function updateConfirmedCategory(gmail: GmailApi, receipt: ConfirmedReceipt): Promise<ReadResult> {
  const { id, userId, gmailMessageId, category: old, flags, transactionId } = receipt;
  if (!transactionId) return "failedCount"; // cannot happen, see the search above
  const message = await fetchMessage(gmail, gmailMessageId);
  if (typeof message === "string") return message;

  try {
    const email = decodeMessage(message);
    const { merchant: foundMerchant, category: foundCategory } = validateReceipt(await extractor.extract(email), email);
    const found = (await findChoice(db, { userId, foundMerchant, foundCategory })) ?? foundCategory;
    const isBetter = old === "OTHER" ? found !== "OTHER" : NEWER_CATEGORIES[old]?.includes(found);
    if (!isBetter) {
      await db.importedReceipt.updateMany({ where: { id }, data: { updatedAt: new Date() } }); // is read now
      return "importedCount";
    }
    await db.$transaction(async (tx) => {
      // Changes nothing if the user chose another category in the meantime.
      const { count: changed } = await tx.transaction.updateMany({
        where: { id: transactionId, userId, category: old },
        data: { category: found },
      });
      if (changed === 0) return;
      const solved = flags.filter((flag) => flag !== "UNCERTAIN_CATEGORY");
      await tx.importedReceipt.updateMany({ where: { id }, data: { category: found, foundMerchant, foundCategory, flags: solved } });
    });
    return "importedCount";
  } catch (error) {
    logUnreadable(gmailMessageId, error);
    return "failedCount";
  }
}

async function fetchMessage(gmail: GmailApi, id: string) {
  try {
    return await getMessage(gmail, id);
  } catch (error) {
    if (!(error instanceof GmailError) || error.code === "NEEDS_RECONNECT") throw error;
    // The email was deleted since the search, so there is nothing to read again later.
    return error.code === "NOT_FOUND" ? "failedCount" : "TEMPORARY_FAILURE";
  }
}

// Opens only PDFs with "GoPay" in their name. Other attachments are never downloaded.
async function fetchStatementPdfs(gmail: GmailApi, message: gmail_v1.Schema$Message) {
  const pdfs: Buffer[] = [];
  for (const { body } of findStatementPdfs(message.payload)) {
    try {
      const data = body?.data ?? (await getAttachment(gmail, message.id ?? "", body?.attachmentId ?? ""));
      pdfs.push(Buffer.from(data, "base64url"));
    } catch (error) {
      if (!(error instanceof GmailError) || error.code === "NEEDS_RECONNECT") throw error;
      return error.code === "NOT_FOUND" ? "failedCount" : "TEMPORARY_FAILURE";
    }
  }
  return pdfs;
}

type Owner = { userId: string; id?: string; ignoreIds?: string[]; statementLine?: number };

async function readReceipt(message: gmail_v1.Schema$Message, owner: Owner) {
  const email = decodeMessage(message);
  return toReceipt(await extractor.extract(email), email, owner);
}

async function toReceipt(extracted: ExtractedReceipt, email: DecodedEmail, owner: Owner) {
  const { items, date, amount, ...draft } = validateReceipt(extracted, email);
  const found = { foundMerchant: draft.merchant, foundCategory: draft.category };
  const choice = await findChoice(db, { userId: owner.userId, ...found });
  const receipt = {
    ...draft,
    ...found,
    category: choice ?? draft.category,
    flags: choice ? draft.flags.filter((flag) => flag !== "UNCERTAIN_CATEGORY") : draft.flags,
    sender: hideCardNumbers(email.senderAddress).slice(0, 300),
    subject: hideCardNumbers(email.subject).slice(0, 500),
    receivedAt: email.receivedAt,
    amount: amount === null ? null : new Prisma.Decimal(amount),
    date: new Date(date),
    items: items ?? Prisma.DbNull,
    status: draft.skipReason ? ("SKIPPED" as const) : ("PENDING_REVIEW" as const),
  };
  const duplicate = draft.skipReason
    ? { duplicateReceiptId: null, duplicateTransactionId: null }
    : await findDuplicate(db, { ...receipt, ...owner, amountIdr: null });
  if (duplicate.duplicateReceiptId || duplicate.duplicateTransactionId) {
    receipt.flags.push("POSSIBLE_DUPLICATE");
  }
  return { ...receipt, ...duplicate };
}

// One bad email must not stop the sync. Log only IDs, never the content.
function logUnreadable(id: string, error: unknown) {
  console.error("Could not read Gmail message:", id, error instanceof Error ? error.name : "");
}

function toSyncResponse(sync: GmailSync) {
  const { userId, ...rest } = sync;
  return rest;
}
