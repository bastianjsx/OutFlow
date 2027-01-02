-- DropIndex
DROP INDEX "ImportedReceipt_userId_gmailAddress_gmailMessageId_key";

-- AlterTable
ALTER TABLE "ImportedReceipt" ADD COLUMN     "statementLine" INTEGER NOT NULL DEFAULT 0;

-- CreateIndex
CREATE UNIQUE INDEX "ImportedReceipt_userId_gmailAddress_gmailMessageId_statemen_key" ON "ImportedReceipt"("userId", "gmailAddress", "gmailMessageId", "statementLine");
