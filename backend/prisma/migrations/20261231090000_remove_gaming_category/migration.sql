-- Everything saved as GAMING becomes ENTERTAINMENT. PostgreSQL cannot remove one value from an
-- enum, so make a new enum without it and move both columns over. All or nothing.
BEGIN;
UPDATE "Transaction" SET "category" = 'ENTERTAINMENT' WHERE "category" = 'GAMING';
UPDATE "ImportedReceipt" SET "category" = 'ENTERTAINMENT' WHERE "category" = 'GAMING';
CREATE TYPE "Category_new" AS ENUM ('FOOD_BEVERAGE', 'GROCERIES', 'TRANSPORTATION', 'SHOPPING', 'ENTERTAINMENT', 'LIFESTYLE', 'STEAM', 'BILLS_UTILITIES', 'HEALTHCARE', 'EDUCATION', 'TRAVEL', 'OTHER', 'INCOME', 'TOP_UP', 'TRANSFER');
ALTER TABLE "ImportedReceipt" ALTER COLUMN "category" DROP DEFAULT;
ALTER TABLE "Transaction" ALTER COLUMN "category" TYPE "Category_new" USING ("category"::text::"Category_new");
ALTER TABLE "ImportedReceipt" ALTER COLUMN "category" TYPE "Category_new" USING ("category"::text::"Category_new");
ALTER TYPE "Category" RENAME TO "Category_old";
ALTER TYPE "Category_new" RENAME TO "Category";
DROP TYPE "Category_old";
ALTER TABLE "ImportedReceipt" ALTER COLUMN "category" SET DEFAULT 'OTHER';
COMMIT;
