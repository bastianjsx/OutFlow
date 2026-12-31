-- AlterTable
ALTER TABLE "ImportedReceipt" ADD COLUMN     "foundCategory" "Category",
ADD COLUMN     "foundMerchant" TEXT;

-- CreateTable
CREATE TABLE "CategoryChoice" (
    "userId" TEXT NOT NULL,
    "shop" TEXT NOT NULL,
    "foundCategory" "Category" NOT NULL,
    "category" "Category" NOT NULL,

    CONSTRAINT "CategoryChoice_pkey" PRIMARY KEY ("userId","shop","foundCategory")
);

-- AddForeignKey
ALTER TABLE "CategoryChoice" ADD CONSTRAINT "CategoryChoice_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- For receipts from before this change, use what is saved now.
UPDATE "ImportedReceipt" SET "foundMerchant" = "merchant", "foundCategory" = "category" WHERE "merchant" IS NOT NULL;
