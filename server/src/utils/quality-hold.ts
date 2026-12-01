import { Prisma } from '@prisma/client';
import { Decimal } from '@prisma/client/runtime/library';

// Pending and rejected returns stay held until approved or physically written off.
export async function qualityHeldQuantity(tx: Prisma.TransactionClient, batchId: string, locationId: string) {
  const totals = await tx.outboundReturn.aggregate({
    where: { qualityRequired: true, locationId, allocation: { batchId } },
    _sum: { quantity: true, approvedQty: true, writtenOffQty: true },
  });
  return new Decimal(totals._sum.quantity || 0).minus(totals._sum.approvedQty || 0).minus(totals._sum.writtenOffQty || 0);
}
