-- AlterTable
ALTER TABLE "Transaction" ADD COLUMN     "paymentMethod" TEXT;

-- Fill it in for the receipts that are already confirmed.
-- The same names as in src/services/gmail/paymentSource.ts.
UPDATE "Transaction" AS t
SET "paymentMethod" = CASE
  WHEN r."paymentMethod" ~* '\movo\M' THEN 'OVO'
  WHEN r."paymentMethod" ~* '\mgo-?pay\M' THEN 'GoPay'
  WHEN r."paymentMethod" ~* '\mdana\M' THEN 'DANA'
  WHEN r."paymentMethod" ~* '\mshopee ?pay\M' THEN 'ShopeePay'
  WHEN r."paymentMethod" ~* '\mlink ?aja\M' THEN 'LinkAja'
  WHEN r."paymentMethod" ~* '\mgrab ?pay\M' THEN 'GrabPay'
  WHEN r."paymentMethod" ~* '\m(bca|tahapan)\M' THEN 'BCA'
  WHEN r."paymentMethod" ~* '\m(mandiri|livin)\M' THEN 'Mandiri'
  WHEN r."paymentMethod" ~* '\m(bri|brimo)\M' THEN 'BRI'
  WHEN r."paymentMethod" ~* '\mbni\M' THEN 'BNI'
  WHEN r."paymentMethod" ~* '\mbsi\M' THEN 'BSI'
  WHEN r."paymentMethod" ~* '\mcimb\M' THEN 'CIMB Niaga'
  WHEN r."paymentMethod" ~* '\mpermata\M' THEN 'Permata'
  WHEN r."paymentMethod" ~* '\mjago\M' THEN 'Jago'
  WHEN r."paymentMethod" ~* '\mjenius\M' THEN 'Jenius'
  WHEN r."paymentMethod" ~* '\mseabank\M' THEN 'SeaBank'
  WHEN r."sender" ~* '@([a-z0-9-]+\.)*bca\.co\.id$' THEN 'BCA'
  ELSE r."paymentMethod"
END
FROM "ImportedReceipt" AS r
WHERE r."transactionId" = t."id";
