-- CreateEnum
CREATE TYPE "ContractStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'DISPATCHED', 'FAILED');

-- CreateEnum
CREATE TYPE "DispatchTarget" AS ENUM ('nobilva', 'dashboard');

-- CreateTable
CREATE TABLE "Contract" (
    "id" TEXT NOT NULL,
    "studentEmail" TEXT NOT NULL,
    "studentDisplayName" TEXT NOT NULL,
    "studentBirthdate" TEXT,
    "parentEmail" TEXT NOT NULL,
    "parentDisplayName" TEXT,
    "parentPhone" TEXT,
    "addressPrefecture" TEXT,
    "addressLine" TEXT,
    "planCode" TEXT NOT NULL,
    "planLabel" TEXT NOT NULL,
    "monthlyFeeYen" INTEGER NOT NULL,
    "agreedTermsVersion" TEXT NOT NULL,
    "agreedPrivacyVersion" TEXT NOT NULL,
    "contractDocumentText" TEXT NOT NULL,
    "contractDocumentSha256" TEXT NOT NULL,
    "pdfBytes" BYTEA,
    "status" "ContractStatus" NOT NULL DEFAULT 'DRAFT',
    "submittedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Contract_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ConsentEvent" (
    "id" TEXT NOT NULL,
    "contractId" TEXT NOT NULL,
    "step" TEXT NOT NULL,
    "payload" JSONB NOT NULL DEFAULT '{}',
    "ip" TEXT,
    "userAgent" TEXT,
    "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ConsentEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlanVariant" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "plans" JSONB NOT NULL,
    "expiresAt" TIMESTAMP(3),
    "maxUses" INTEGER,
    "usedCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlanVariant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Dispatch" (
    "id" TEXT NOT NULL,
    "contractId" TEXT NOT NULL,
    "target" "DispatchTarget" NOT NULL,
    "url" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastStatus" INTEGER,
    "lastResponse" TEXT,
    "succeededAt" TIMESTAMP(3),
    "lastAttemptAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Dispatch_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Contract_studentEmail_idx" ON "Contract"("studentEmail");

-- CreateIndex
CREATE INDEX "Contract_parentEmail_idx" ON "Contract"("parentEmail");

-- CreateIndex
CREATE INDEX "Contract_status_idx" ON "Contract"("status");

-- CreateIndex
CREATE INDEX "ConsentEvent_contractId_idx" ON "ConsentEvent"("contractId");

-- CreateIndex
CREATE UNIQUE INDEX "PlanVariant_slug_key" ON "PlanVariant"("slug");

-- CreateIndex
CREATE INDEX "Dispatch_contractId_target_idx" ON "Dispatch"("contractId", "target");

-- CreateIndex
CREATE INDEX "Dispatch_succeededAt_idx" ON "Dispatch"("succeededAt");

-- AddForeignKey
ALTER TABLE "ConsentEvent" ADD CONSTRAINT "ConsentEvent_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "Contract"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Dispatch" ADD CONSTRAINT "Dispatch_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "Contract"("id") ON DELETE CASCADE ON UPDATE CASCADE;
