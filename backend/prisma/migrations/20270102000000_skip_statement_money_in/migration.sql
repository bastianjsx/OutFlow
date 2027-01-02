-- The first version also imported top-ups and cashbacks from the GoPay statement.
-- Only what still waits for review changes. Nothing is deleted.
UPDATE "ImportedReceipt"
SET "status" = 'SKIPPED', "skipReason" = 'NOT_AN_EXPENSE', "updatedAt" = CURRENT_TIMESTAMP
WHERE "statementLine" > 0
  AND "status" = 'PENDING_REVIEW'
  AND (
    "foundCategory" IN ('TOP_UP', 'INCOME')
    OR ("foundMerchant" ~* '\mcash ?back\M' AND "amount" IS NULL)
  );
