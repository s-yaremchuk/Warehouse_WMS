import assert from 'node:assert/strict';
import { BatchStatus, MovementType, Role, ZoneType, type PrismaClient } from '@prisma/client';
import { Decimal } from '@prisma/client/runtime/library';

/** Verify both demonstration coverage and stock reconciliation after seeding. */
export async function verifyDemoData(prisma: PrismaClient) {
  const [stocks, movements, orders, returns, batches, users, locations, inbound, products] = await Promise.all([
    prisma.stockItem.findMany(), prisma.stockMovement.findMany(),
    prisma.outboundOrder.findMany({ include: { lines: { include: { allocations: true } } } }),
    prisma.outboundReturn.findMany(), prisma.batch.findMany(), prisma.user.findMany(),
    prisma.location.findMany(), prisma.inboundOrder.findMany({ include: { lines: true } }), prisma.product.findMany(),
  ]);
  const covers = (actual: string[], expected: string[]) => expected.forEach((value) => assert(actual.includes(value), 'Missing demo case: ' + value));
  covers(movements.map((item) => item.type), Object.values(MovementType));
  assert(movements.some((item) => item.type === 'WRITE_OFF' && item.referenceDoc?.startsWith('WO-')), 'General stock disposal demo');
  covers(batches.map((item) => item.status), Object.values(BatchStatus));
  covers(users.map((item) => item.role), Object.values(Role));
  covers(locations.map((item) => item.zone), Object.values(ZoneType));
  covers(orders.map((item) => item.status), ['DRAFT', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED']);
  covers(inbound.map((item) => item.status), ['DRAFT', 'IN_PROGRESS', 'COMPLETED']);
  assert(returns.some((item) => item.qualityRequired && item.quantity.greaterThan(item.approvedQty.plus(item.rejectedQty))), 'Pending QC');
  assert(returns.some((item) => item.approvedQty.equals(item.quantity)), 'Approved QC');
  assert(returns.some((item) => item.rejectedQty.greaterThan(item.writtenOffQty)), 'Pending write-off');
  assert(returns.some((item) => item.writtenOffQty.greaterThan(0) && item.writtenOffQty.lessThan(item.rejectedQty)), 'Partial write-off');
  assert(returns.some((item) => item.writtenOffQty.equals(item.quantity)), 'Complete write-off');
  assert(returns.some((item) => !item.qualityRequired), 'Return after cancellation');

  const key = (batchId: string, locationId: string) => batchId + ':' + locationId;
  const physical = new Map<string, Decimal>();
  const reserved = new Map<string, Decimal>();
  const add = (map: Map<string, Decimal>, id: string, qty: Decimal) => map.set(id, (map.get(id) || new Decimal(0)).plus(qty));
  // These events describe a decision or document state, not a physical movement.
  const informational: MovementType[] = ['PICKING_RESERVATION', 'RESERVATION_RELEASE', 'OUTBOUND_DISPATCH', 'RETURN_QUALITY_REJECT'];
  for (const event of movements) {
    if (informational.includes(event.type)) continue;
    if (event.sourceLocId) add(physical, key(event.batchId, event.sourceLocId), event.quantity.negated());
    if (event.targetLocId) add(physical, key(event.batchId, event.targetLocId), event.quantity);
  }
  for (const order of orders) for (const line of order.lines) {
    assert(line.pickedQty.equals(Decimal.sum(0, ...line.allocations.map((item) => item.pickedQty))), 'Picked line counter: ' + order.documentNumber);
    for (const allocation of line.allocations) {
      const remaining = allocation.allocatedQty.minus(allocation.pickedQty).minus(allocation.releasedQty);
      assert(remaining.greaterThanOrEqualTo(0), 'Negative reservation');
      add(reserved, key(allocation.batchId, allocation.locationId), remaining);
    }
  }
  const stockByKey = new Map(stocks.map((item) => [key(item.batchId, item.locationId), item]));
  for (const id of new Set([...physical.keys(), ...reserved.keys(), ...stockByKey.keys()])) {
    const actual = stockByKey.get(id);
    assert((actual?.quantity || new Decimal(0)).equals(physical.get(id) || 0), 'Physical ledger mismatch: ' + id);
    assert((actual?.reservedQuantity || new Decimal(0)).equals(reserved.get(id) || 0), 'Reservation mismatch: ' + id);
    assert(!actual || actual.quantity.greaterThanOrEqualTo(actual.reservedQuantity), 'Over-reserved stock');
  }
  const allocationBatch = new Map(orders.flatMap((order) => order.lines.flatMap((line) => line.allocations.map((item) => [item.id, item.batchId] as const))));
  const holds = new Map<string, Decimal>();
  for (const returned of returns.filter((item) => item.qualityRequired)) {
    add(holds, key(allocationBatch.get(returned.allocationId)!, returned.locationId), returned.quantity.minus(returned.approvedQty).minus(returned.writtenOffQty));
  }
  for (const [id, held] of holds) {
    const stock = stockByKey.get(id);
    assert((stock?.quantity || new Decimal(0)).minus(stock?.reservedQuantity || 0).greaterThanOrEqualTo(held), 'Unbacked QC hold');
  }
  for (const order of inbound) {
    assert(order.lines.every((line) => line.receivedQty.lessThanOrEqualTo(line.expectedQty)), 'Over-received inbound');
    assert.equal(order.status === 'COMPLETED', order.lines.every((line) => line.receivedQty.equals(line.expectedQty)));
  }
  assert(products.every((product) => batches.some((batch) => batch.productId === product.id)), 'Products without demo batches');
  return { users: users.length, products: products.length, locations: locations.length, batches: batches.length,
    inbound: inbound.length, outbound: orders.length, returns: returns.length, movements: movements.length };
}
