ALTER TABLE "OutboundReturn"
ADD COLUMN "writtenOffQty" DECIMAL(12,3) NOT NULL DEFAULT 0,
ADD CONSTRAINT "OutboundReturn_written_off_check" CHECK (
  "writtenOffQty" >= 0 AND "writtenOffQty" <= "rejectedQty"
);

CREATE TABLE "ReturnWriteOff" (
  "id" TEXT NOT NULL,
  "returnId" TEXT NOT NULL,
  "quantity" DECIMAL(12,3) NOT NULL,
  "reason" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ReturnWriteOff_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ReturnWriteOff_quantity_check" CHECK ("quantity" > 0)
);
CREATE INDEX "ReturnWriteOff_returnId_createdAt_idx" ON "ReturnWriteOff"("returnId", "createdAt");
ALTER TABLE "ReturnWriteOff" ADD CONSTRAINT "ReturnWriteOff_returnId_fkey"
FOREIGN KEY ("returnId") REFERENCES "OutboundReturn"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ReturnWriteOff" ADD CONSTRAINT "ReturnWriteOff_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
