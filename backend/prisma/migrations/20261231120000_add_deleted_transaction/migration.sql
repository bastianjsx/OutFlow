-- CreateTable
CREATE TABLE "DeletedTransaction" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "deletedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DeletedTransaction_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DeletedTransaction_deletedAt_idx" ON "DeletedTransaction"("deletedAt");

-- AddForeignKey
ALTER TABLE "DeletedTransaction" ADD CONSTRAINT "DeletedTransaction_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

