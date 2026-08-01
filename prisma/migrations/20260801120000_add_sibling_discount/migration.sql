-- Add sibling discount flag to Contract.
-- Existing rows default to false (no discount applied retroactively).
ALTER TABLE "Contract" ADD COLUMN "hasSiblingDiscount" BOOLEAN NOT NULL DEFAULT false;
