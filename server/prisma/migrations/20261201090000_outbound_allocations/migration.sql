CREATE TABLE "OutboundAllocation" (
    "id" TEXT NOT NULL,
    "lineId" TEXT NOT NULL,
    "batchId" TEXT NOT NULL,
    "locationId" TEXT NOT NULL,
    "allocatedQty" DECIMAL(12,3) NOT NULL,
    "pickedQty" DECIMAL(12,3) NOT NULL DEFAULT 0,
    CONSTRAINT "OutboundAllocation_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "OutboundAllocation_quantities_check" CHECK (
      "allocatedQty" > 0 AND "pickedQty" >= 0 AND "pickedQty" <= "allocatedQty"
    )
);

CREATE UNIQUE INDEX "OutboundAllocation_lineId_batchId_locationId_key"
ON "OutboundAllocation"("lineId", "batchId", "locationId");

ALTER TABLE "OutboundAllocation" ADD CONSTRAINT "OutboundAllocation_lineId_fkey"
FOREIGN KEY ("lineId") REFERENCES "OutboundLine"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "OutboundAllocation" ADD CONSTRAINT "OutboundAllocation_batchId_fkey"
FOREIGN KEY ("batchId") REFERENCES "Batch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "OutboundAllocation" ADD CONSTRAINT "OutboundAllocation_locationId_fkey"
FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
