-- CreateEnum
CREATE TYPE "GmailStatus" AS ENUM ('CONNECTED', 'NEEDS_RECONNECT');

-- CreateEnum
CREATE TYPE "SyncStatus" AS ENUM ('RUNNING', 'COMPLETED', 'FAILED');

-- CreateEnum
CREATE TYPE "ReceiptStatus" AS ENUM ('PENDING_REVIEW', 'CONFIRMED', 'REJECTED', 'SKIPPED', 'FAILED');

-- CreateTable
CREATE TABLE "GmailConnection" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "encryptedRefreshToken" TEXT NOT NULL,
    "status" "GmailStatus" NOT NULL DEFAULT 'CONNECTED',
    "connectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSyncedAt" TIMESTAMP(3),

    CONSTRAINT "GmailConnection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GmailOAuthState" (
    "stateHash" TEXT NOT NULL,
    "browserHash" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GmailOAuthState_pkey" PRIMARY KEY ("stateHash")
);

-- CreateTable
CREATE TABLE "GmailSync" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "status" "SyncStatus" NOT NULL DEFAULT 'RUNNING',
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),
    "foundCount" INTEGER NOT NULL DEFAULT 0,
    "importedCount" INTEGER NOT NULL DEFAULT 0,
    "skippedCount" INTEGER NOT NULL DEFAULT 0,
    "failedCount" INTEGER NOT NULL DEFAULT 0,
    "errorCode" TEXT,

    CONSTRAINT "GmailSync_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ImportedReceipt" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "gmailAddress" TEXT NOT NULL,
    "gmailMessageId" TEXT NOT NULL,
    "sender" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL,
    "merchant" TEXT,
    "description" TEXT,
    "amount" DECIMAL(18,3),
    "currency" TEXT,
    "amountIdr" INTEGER,
    "date" DATE,
    "category" "Category" NOT NULL DEFAULT 'OTHER',
    "transactionRef" TEXT,
    "paymentMethod" TEXT,
    "items" JSONB,
    "flags" TEXT[],
    "status" "ReceiptStatus" NOT NULL DEFAULT 'PENDING_REVIEW',
    "skipReason" TEXT,
    "transactionId" TEXT,
    "duplicateReceiptId" TEXT,
    "duplicateTransactionId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ImportedReceipt_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "GmailConnection_userId_key" ON "GmailConnection"("userId");

-- CreateIndex
CREATE INDEX "GmailSync_userId_startedAt_idx" ON "GmailSync"("userId", "startedAt");

-- CreateIndex
CREATE UNIQUE INDEX "ImportedReceipt_transactionId_key" ON "ImportedReceipt"("transactionId");

-- CreateIndex
CREATE INDEX "ImportedReceipt_userId_status_receivedAt_idx" ON "ImportedReceipt"("userId", "status", "receivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "ImportedReceipt_userId_gmailAddress_gmailMessageId_key" ON "ImportedReceipt"("userId", "gmailAddress", "gmailMessageId");

-- AddForeignKey
ALTER TABLE "GmailConnection" ADD CONSTRAINT "GmailConnection_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GmailOAuthState" ADD CONSTRAINT "GmailOAuthState_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GmailSync" ADD CONSTRAINT "GmailSync_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ImportedReceipt" ADD CONSTRAINT "ImportedReceipt_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ImportedReceipt" ADD CONSTRAINT "ImportedReceipt_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "Transaction"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ImportedReceipt" ADD CONSTRAINT "ImportedReceipt_duplicateTransactionId_fkey" FOREIGN KEY ("duplicateTransactionId") REFERENCES "Transaction"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ImportedReceipt" ADD CONSTRAINT "ImportedReceipt_duplicateReceiptId_fkey" FOREIGN KEY ("duplicateReceiptId") REFERENCES "ImportedReceipt"("id") ON DELETE SET NULL ON UPDATE CASCADE;
