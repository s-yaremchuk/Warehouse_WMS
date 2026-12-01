ALTER TYPE "MovementType" ADD VALUE 'RETURN_QUALITY_RELEASE';
ALTER TYPE "MovementType" ADD VALUE 'RETURN_QUALITY_REJECT';
CREATE TYPE "QualityDecision" AS ENUM ('APPROVE', 'REJECT');

ALTER TABLE "OutboundReturn"
ADD COLUMN "qualityRequired" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "approvedQty" DECIMAL(12,3) NOT NULL DEFAULT 0,
ADD COLUMN "rejectedQty" DECIMAL(12,3) NOT NULL DEFAULT 0,
ADD CONSTRAINT "OutboundReturn_quality_quantities_check" CHECK (
  "approvedQty" >= 0 AND "rejectedQty" >= 0 AND "approvedQty" + "rejectedQty" <= "quantity"
  AND ("qualityRequired" OR ("approvedQty" = 0 AND "rejectedQty" = 0))
);

-- Existing quarantined returns enter the queue without changing physical stock.
UPDATE "OutboundReturn" AS r SET "qualityRequired" = true
FROM "Location" AS l WHERE r."locationId" = l."id" AND l."zone" = 'QUARANTINE';

CREATE TABLE "ReturnQualityInspection" (
  "id" TEXT NOT NULL,
  "returnId" TEXT NOT NULL,
  "decision" "QualityDecision" NOT NULL,
  "quantity" DECIMAL(12,3) NOT NULL,
  "targetLocationId" TEXT,
  "identityMatched" BOOLEAN NOT NULL,
  "packagingIntact" BOOLEAN NOT NULL,
  "conditionAcceptable" BOOLEAN NOT NULL,
  "note" TEXT NOT NULL,
  "inspectorId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ReturnQualityInspection_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ReturnQualityInspection_quantity_check" CHECK ("quantity" > 0),
  CONSTRAINT "ReturnQualityInspection_decision_check" CHECK (
    ("decision" = 'APPROVE' AND "targetLocationId" IS NOT NULL
      AND "identityMatched" AND "packagingIntact" AND "conditionAcceptable")
    OR ("decision" = 'REJECT' AND "targetLocationId" IS NULL)
  )
);
CREATE INDEX "ReturnQualityInspection_returnId_createdAt_idx" ON "ReturnQualityInspection"("returnId", "createdAt");
ALTER TABLE "ReturnQualityInspection" ADD CONSTRAINT "ReturnQualityInspection_returnId_fkey"
FOREIGN KEY ("returnId") REFERENCES "OutboundReturn"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ReturnQualityInspection" ADD CONSTRAINT "ReturnQualityInspection_targetLocationId_fkey"
FOREIGN KEY ("targetLocationId") REFERENCES "Location"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ReturnQualityInspection" ADD CONSTRAINT "ReturnQualityInspection_inspectorId_fkey"
FOREIGN KEY ("inspectorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
