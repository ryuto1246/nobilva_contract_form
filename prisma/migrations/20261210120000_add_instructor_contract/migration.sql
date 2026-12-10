-- CreateEnum
CREATE TYPE "InstructorContractStatus" AS ENUM ('INVITED', 'SIGNED', 'REVOKED');

-- CreateEnum
CREATE TYPE "InstructorDispatchTarget" AS ENUM ('dashboard_hr');

-- CreateTable
CREATE TABLE "InstructorContract" (
    "id" TEXT NOT NULL,
    "inviteTokenHash" TEXT NOT NULL,
    "inviteExpiresAt" TIMESTAMP(3) NOT NULL,
    "invitedName" TEXT NOT NULL,
    "invitedEmail" TEXT NOT NULL,
    "duties" JSONB NOT NULL,
    "rates" JSONB NOT NULL,
    "startDate" TEXT NOT NULL,
    "conditionsNote" TEXT,
    "dashboardPersonId" TEXT,
    "displayName" TEXT,
    "furigana" TEXT,
    "email" TEXT,
    "phone" TEXT,
    "birthdate" TEXT,
    "addressPrefecture" TEXT,
    "addressLine" TEXT,
    "businessName" TEXT,
    "invoiceNumber" TEXT,
    "agreementVersion" TEXT,
    "agreedPrivacyVersion" TEXT,
    "contractDocumentText" TEXT,
    "contractDocumentSha256" TEXT,
    "pdfBytes" BYTEA,
    "pdfAccessToken" TEXT,
    "status" "InstructorContractStatus" NOT NULL DEFAULT 'INVITED',
    "signedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InstructorContract_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InstructorConsentEvent" (
    "id" TEXT NOT NULL,
    "instructorContractId" TEXT NOT NULL,
    "step" TEXT NOT NULL,
    "payload" JSONB NOT NULL DEFAULT '{}',
    "ip" TEXT,
    "userAgent" TEXT,
    "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InstructorConsentEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InstructorDispatch" (
    "id" TEXT NOT NULL,
    "instructorContractId" TEXT NOT NULL,
    "target" "InstructorDispatchTarget" NOT NULL,
    "url" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastStatus" INTEGER,
    "lastResponse" TEXT,
    "succeededAt" TIMESTAMP(3),
    "lastAttemptAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InstructorDispatch_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "InstructorContract_inviteTokenHash_key" ON "InstructorContract"("inviteTokenHash");

-- CreateIndex
CREATE UNIQUE INDEX "InstructorContract_pdfAccessToken_key" ON "InstructorContract"("pdfAccessToken");

-- CreateIndex
CREATE INDEX "InstructorContract_status_idx" ON "InstructorContract"("status");

-- CreateIndex
CREATE INDEX "InstructorContract_invitedEmail_idx" ON "InstructorContract"("invitedEmail");

-- CreateIndex
CREATE INDEX "InstructorConsentEvent_instructorContractId_idx" ON "InstructorConsentEvent"("instructorContractId");

-- CreateIndex
CREATE INDEX "InstructorDispatch_instructorContractId_target_idx" ON "InstructorDispatch"("instructorContractId", "target");

-- CreateIndex
CREATE INDEX "InstructorDispatch_succeededAt_idx" ON "InstructorDispatch"("succeededAt");

-- AddForeignKey
ALTER TABLE "InstructorConsentEvent" ADD CONSTRAINT "InstructorConsentEvent_instructorContractId_fkey" FOREIGN KEY ("instructorContractId") REFERENCES "InstructorContract"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InstructorDispatch" ADD CONSTRAINT "InstructorDispatch_instructorContractId_fkey" FOREIGN KEY ("instructorContractId") REFERENCES "InstructorContract"("id") ON DELETE CASCADE ON UPDATE CASCADE;

