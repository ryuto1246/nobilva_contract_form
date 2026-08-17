-- Add furigana (ふりがな) columns to Contract.
-- New submissions require both fields (Zod-enforced in the API layer).
-- Existing rows default to empty string; no retroactive backfill.
ALTER TABLE "Contract" ADD COLUMN "studentFurigana" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Contract" ADD COLUMN "parentFurigana" TEXT NOT NULL DEFAULT '';
