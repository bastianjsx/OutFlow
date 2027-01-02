import type { ImportedReceipt, Prisma } from "../../generated/prisma/client.js";
import { escapeLike } from "../transactionService.js";

const ONE_DAY_MS = 86_400_000;

type Candidate = Pick<
  ImportedReceipt,
  "userId" | "merchant" | "amount" | "currency" | "amountIdr" | "date" | "transactionRef"
> & { id?: string; ignoreIds?: string[]; statementLine?: number };

// Looks for a similar receipt or transaction of the same user. Only reports it:
// two equal purchases can both be real, so the user decides.
export async function findDuplicate(client: Prisma.TransactionClient, receipt: Candidate) {
  const { userId, merchant, transactionRef, amount, currency, date } = receipt;
  if (!merchant) return { duplicateReceiptId: null, duplicateTransactionId: null };

  const sameMerchant = { equals: escapeLike(merchant), mode: "insensitive" as const };
  const otherReceipts: Prisma.ImportedReceiptWhereInput = {
    userId,
    merchant: sameMerchant,
    status: { in: ["PENDING_REVIEW", "CONFIRMED"] },
    id: { notIn: [...(receipt.id ? [receipt.id] : []), ...(receipt.ignoreIds ?? [])] },
  };
  const oldestFirst = { createdAt: "asc" as const };
  const nearDate = date && {
    gte: new Date(date.getTime() - ONE_DAY_MS),
    lte: new Date(date.getTime() + ONE_DAY_MS),
  };

  // A statement lists every payment once, so two equal rows are two real payments.
  // Compare its rows only with what came from somewhere else.
  const isFromStatement = (receipt.statementLine ?? 0) > 0;

  const sameReference = transactionRef
    ? await client.importedReceipt.findFirst({
        where: { ...otherReceipts, transactionRef },
        orderBy: oldestFirst,
      })
    : null;

  const sameReceipt =
    sameReference ??
    (nearDate && amount && currency
      ? await client.importedReceipt.findFirst({
          where: {
            ...otherReceipts, amount, currency, date: nearDate,
            ...(isFromStatement && { statementLine: 0 }),
          },
          orderBy: oldestFirst,
        })
      : null);

  // Normal transactions are always in rupiah.
  const rupiah = currency === "IDR" ? amount?.toNumber() : receipt.amountIdr;
  const sameTransaction =
    nearDate && rupiah && Number.isInteger(rupiah) && rupiah <= 2_147_483_647
      ? await client.transaction.findFirst({
          where: {
            userId, merchant: sameMerchant, amount: rupiah, date: nearDate,
            ...(isFromStatement && {
              OR: [{ importedReceipt: { is: null } }, { importedReceipt: { is: { statementLine: 0 } } }],
            }),
          },
          orderBy: oldestFirst,
        })
      : null;

  return {
    duplicateReceiptId: sameReceipt?.id ?? null,
    duplicateTransactionId: sameTransaction?.id ?? sameReceipt?.transactionId ?? null,
  };
}
