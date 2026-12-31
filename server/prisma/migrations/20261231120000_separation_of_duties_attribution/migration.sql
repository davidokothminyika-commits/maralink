-- Separation of duties attribution fields (operator governance).
-- Additive only; no data loss. Existing rows keep NULL attribution.

ALTER TABLE "companies"
  ADD COLUMN "createdByUserId" TEXT,
  ADD COLUMN "submittedByUserId" TEXT,
  ADD COLUMN "submittedAt" TIMESTAMP(3),
  ADD COLUMN "reviewedByUserId" TEXT,
  ADD COLUMN "reviewedAt" TIMESTAMP(3),
  ADD COLUMN "decisionReason" TEXT;

ALTER TABLE "company_documents"
  ADD COLUMN "uploadedByUserId" TEXT;

ALTER TABLE "routes"
  ADD COLUMN "createdByUserId" TEXT,
  ADD COLUMN "submittedByUserId" TEXT,
  ADD COLUMN "submittedAt" TIMESTAMP(3),
  ADD COLUMN "reviewedByUserId" TEXT,
  ADD COLUMN "reviewedAt" TIMESTAMP(3),
  ADD COLUMN "decisionReason" TEXT;

ALTER TABLE "fares"
  ADD COLUMN "createdByUserId" TEXT,
  ADD COLUMN "submittedByUserId" TEXT,
  ADD COLUMN "submittedAt" TIMESTAMP(3),
  ADD COLUMN "reviewedByUserId" TEXT,
  ADD COLUMN "reviewedAt" TIMESTAMP(3),
  ADD COLUMN "decisionReason" TEXT;

ALTER TABLE "locations"
  ADD COLUMN "requestedByUserId" TEXT,
  ADD COLUMN "createdByUserId" TEXT,
  ADD COLUMN "rejectedByUserId" TEXT,
  ADD COLUMN "rejectedAt" TIMESTAMP(3),
  ADD COLUMN "decisionReason" TEXT;
