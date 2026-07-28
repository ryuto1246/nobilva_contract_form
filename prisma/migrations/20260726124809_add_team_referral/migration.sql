-- CreateEnum
CREATE TYPE "BusinessFormat" AS ENUM ('B2C', 'B2B2C');

-- AlterTable
ALTER TABLE "Contract" ADD COLUMN     "businessFormat" "BusinessFormat" NOT NULL DEFAULT 'B2C',
ADD COLUMN     "teamLabel" TEXT,
ADD COLUMN     "teamSlug" TEXT;
