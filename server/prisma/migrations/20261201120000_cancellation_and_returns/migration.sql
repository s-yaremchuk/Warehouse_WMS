ALTER TYPE "MovementType" ADD VALUE 'RESERVATION_RELEASE';
ALTER TYPE "MovementType" ADD VALUE 'PICKING_RETURN';
ALTER TYPE "MovementType" ADD VALUE 'CUSTOMER_RETURN';

ALTER TABLE "OutboundOrder"
ADD COLUMN "cancelledAt" TIMESTAMP(3),
ADD COLUMN "cancellationReason" TEXT,
ADD COLUMN "cancelledById" TEXT;

ALTER TABLE "OutboundOrder" ADD CONSTRAINT "OutboundOrder_cancelledById_fkey"
FOREIGN KEY ("cancelledById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "OutboundAllocation"
ADD COLUMN "releasedQty" DECIMAL(12,3) NOT NULL DEFAULT 0,
ADD COLUMN "returnedQty" DECIMAL(12,3) NOT NULL DEFAULT 0,
ADD CONSTRAINT "OutboundAllocation_release_return_check" CHECK (
  "releasedQty" >= 0 AND "pickedQty" + "releasedQty" <= "allocatedQty"
  AND "returnedQty" >= 0 AND "returnedQty" <= "pickedQty"
);

CREATE TABLE "OutboundReturn" (
  "id" TEXT NOT NULL,
  "allocationId" TEXT NOT NULL,
  "locationId" TEXT NOT NULL,
  "quantity" DECIMAL(12,3) NOT NULL,
  "reason" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "OutboundReturn_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "OutboundReturn_quantity_check" CHECK ("quantity" > 0)
);
CREATE INDEX "OutboundReturn_allocationId_createdAt_idx" ON "OutboundReturn"("allocationId", "createdAt");
ALTER TABLE "OutboundReturn" ADD CONSTRAINT "OutboundReturn_allocationId_fkey"
FOREIGN KEY ("allocationId") REFERENCES "OutboundAllocation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "OutboundReturn" ADD CONSTRAINT "OutboundReturn_locationId_fkey"
FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "OutboundReturn" ADD CONSTRAINT "OutboundReturn_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
