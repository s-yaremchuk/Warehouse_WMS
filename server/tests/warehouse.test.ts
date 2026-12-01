import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import type { PrismaClient } from '@prisma/client';
import { Decimal } from '@prisma/client/runtime/library';

// Use a separate database. Never fall back to the application's DATABASE_URL.
const testUrl = process.env.TEST_DATABASE_URL;
if (!testUrl || !new URL(testUrl).pathname.endsWith('_test')) {
  throw new Error('Set TEST_DATABASE_URL to a dedicated PostgreSQL database whose name ends in _test');
}
process.env.DATABASE_URL = testUrl;

test('WMS transactional workflows', async (t) => {
  const { prisma } = await import('../src/config/index.js');
  const { OutboundService } = await import('../src/services/outbound.service.js');
  const { StockService } = await import('../src/services/stock.service.js');
  const { InboundService } = await import('../src/services/inbound.service.js');
  const { QualityService } = await import('../src/services/quality.service.js');
  const { OutboundPickLineSchema, StockAdjustSchema, OutboundCancelSchema, OutboundReturnSchema, ReturnQualityInspectionSchema, ReturnWriteOffSchema } = await import('../src/schemas/index.js');
  const prefix = 'test-' + randomUUID();
  const productIds: string[] = [];
  const outboundIds: string[] = [];
  const inboundIds: string[] = [];
  const user = await prisma.user.create({ data: { email: prefix + '@wms.test', fullName: 'Test worker', passwordHash: 'unused', role: 'ADMIN' } });
  const storage = await prisma.location.create({ data: { code: prefix + '-S', barcode: prefix + '-S', zone: 'STORAGE' } });
  const receiving = await prisma.location.create({ data: { code: prefix + '-R', barcode: prefix + '-R', zone: 'RECEIVING' } });
  const target = await prisma.location.create({ data: { code: prefix + '-T', barcode: prefix + '-T', zone: 'PICKING' } });
  const quarantineLocation = await prisma.location.create({ data: { code: prefix + '-Q', barcode: prefix + '-Q', zone: 'QUARANTINE' } });
  const product = async () => {
    const row = await prisma.product.create({ data: { sku: prefix + '-' + productIds.length, name: 'Test product' } });
    productIds.push(row.id); return row;
  };
  const stock = async (productId: string, quantity: number, days: number, status: 'ACTIVE' | 'QUARANTINE' = 'ACTIVE') => {
    const batch = await prisma.batch.create({ data: { productId, batchNumber: randomUUID(), expiryDate: new Date(Date.now() + days * 86400000), status } });
    await prisma.stockItem.create({ data: { batchId: batch.id, locationId: storage.id, quantity } });
    return batch;
  };
  const order = async (lines: Array<{ productId: string; requestedQty: number }>) => {
    const row = await OutboundService.createOrder({ documentNumber: prefix + '-' + outboundIds.length, lines });
    outboundIds.push(row.id); return row;
  };
  const getStock = (batchId: string) => prisma.stockItem.findUniqueOrThrow({ where: { batchId_locationId: { batchId, locationId: storage.id } } });
  const pick = (orderId: string, a: { lineId: string; batchId: string; locationId: string }, pickedQty: number) =>
    OutboundService.pickLine({ orderId, ...a, pickedQty, userId: user.id });
  const planned = async (quantity = 5, picked = 0) => {
    const p = await product(); const batch = await stock(p.id, quantity, 30);
    const created = await order([{ productId: p.id, requestedQty: quantity }]);
    const doc = await OutboundService.allocateOrder(created.id, user.id);
    const allocation = doc.lines[0].allocations[0];
    if (picked > 0) await pick(doc.id, allocation, picked);
    return { doc, allocation, batch, product: p };
  };
  const returnPayload = (orderId: string, allocationId: string, quantity: number, targetLocationId = storage.id) => ({
    orderId, allocationId, quantity, targetLocationId, userId: user.id,
    requestId: randomUUID(), reason: 'Physical return confirmed',
  });
  const qualityCase = async (quantity = 5) => {
    const fixture = await planned(quantity, quantity);
    await OutboundService.dispatchOrder(fixture.doc.id, user.id);
    const payload = returnPayload(fixture.doc.id, fixture.allocation.id, quantity, quarantineLocation.id);
    await OutboundService.returnStock(payload);
    return { ...fixture, returnId: payload.requestId };
  };
  const qualityPayload = (returnId: string, quantity: number, decision: 'APPROVE' | 'REJECT' = 'APPROVE') => ({
    returnId, requestId: randomUUID(), decision, quantity,
    ...(decision === 'APPROVE' ? { targetLocationId: storage.id } : {}),
    checks: { identityMatched: true, packagingIntact: true, conditionAcceptable: true },
    note: 'Physical quality inspection confirmed', inspectorId: user.id,
  });
  const writeOffPayload = (returnId: string, quantity: number) => ({
    returnId, requestId: randomUUID(), quantity, reason: 'Damaged goods physically removed', userId: user.id,
  });
  const quarantineStock = (batchId: string) => prisma.stockItem.findUniqueOrThrow({ where: {
    batchId_locationId: { batchId, locationId: quarantineLocation.id },
  } });
  try {
    await t.test('a shortage rolls back every line, reservation and audit event', async () => {
      const a = await product(); const b = await product();
      const batch = await stock(a.id, 5, 20);
      const doc = await order([{ productId: a.id, requestedQty: 3 }, { productId: b.id, requestedQty: 1 }]);
      await assert.rejects(OutboundService.allocateOrder(doc.id, user.id), /Недостатньо/);
      assert.equal((await getStock(batch.id)).reservedQuantity.toString(), '0');
      assert.equal((await OutboundService.getOrderById(doc.id)).status, 'DRAFT');
      assert.equal(await prisma.outboundAllocation.count({ where: { line: { orderId: doc.id } } }), 0);
      assert.equal(await prisma.stockMovement.count({ where: { referenceDoc: doc.documentNumber } }), 0);
    });

    await t.test('FEFO excludes expired and quarantine batches and blocked locations', async () => {
      const p = await product();
      const expired = await stock(p.id, 100, -1);
      const quarantine = await stock(p.id, 100, 1, 'QUARANTINE');
      const valid = await stock(p.id, 3, 10);
      const tooMuch = await order([{ productId: p.id, requestedQty: 4 }]);
      await assert.rejects(OutboundService.allocateOrder(tooMuch.id, user.id), /Недостатньо/);
      const doc = await order([{ productId: p.id, requestedQty: 3 }]);
      const plan = await OutboundService.allocateOrder(doc.id, user.id);
      assert.equal(plan.lines[0].allocations[0].batchId, valid.id);
      assert.equal((await getStock(expired.id)).reservedQuantity.toString(), '0');
      assert.equal((await getStock(quarantine.id)).reservedQuantity.toString(), '0');
      const other = await product(); await stock(other.id, 2, 3);
      await prisma.location.update({ where: { id: storage.id }, data: { isBlocked: true } });
      try {
        const blocked = await order([{ productId: other.id, requestedQty: 1 }]);
        await assert.rejects(OutboundService.allocateOrder(blocked.id, user.id), /Недостатньо/);
      } finally { await prisma.location.update({ where: { id: storage.id }, data: { isBlocked: false } }); }
    });

    await t.test('multi-batch FEFO survives reload, permits partial picks and blocks early dispatch', async () => {
      const p = await product(); const early = await stock(p.id, 2, 3); await stock(p.id, 3, 15);
      const doc = await order([{ productId: p.id, requestedQty: 3 }]);
      await OutboundService.allocateOrder(doc.id, user.id);
      const reloaded = await OutboundService.getOrderById(doc.id);
      const allocations = reloaded.lines[0].allocations.sort((a, b) => a.batch.expiryDate.getTime() - b.batch.expiryDate.getTime());
      assert.deepEqual(allocations.map((a) => [a.batchId, a.allocatedQty.toString()]), [[early.id, '2'], [allocations[1].batchId, '1']]);
      await assert.rejects(OutboundService.dispatchOrder(doc.id, user.id), /лише після/);
      await OutboundService.allocateOrder(doc.id, user.id);
      assert.equal((await getStock(early.id)).reservedQuantity.toString(), '2');
      const foreign = await order([{ productId: p.id, requestedQty: 1 }]);
      await assert.rejects(pick(foreign.id, allocations[0], 1), /не належить/);
      await assert.rejects(pick(doc.id, { ...allocations[0], batchId: allocations[1].batchId }, 2), /резерву/);
      await pick(doc.id, allocations[0], 1);
      assert.equal((await getStock(early.id)).quantity.toString(), '1');
      await assert.rejects(pick(doc.id, allocations[0], 2), /перевищує|резерву/);
      await pick(doc.id, allocations[0], 1);
      await pick(doc.id, allocations[1], 1);
      await assert.rejects(pick(doc.id, allocations[0], 1), /перевищує/);
      const beforeDispatch = (await getStock(allocations[1].batchId)).quantity.toString();
      await OutboundService.dispatchOrder(doc.id, user.id);
      await OutboundService.dispatchOrder(doc.id, user.id);
      assert.equal((await OutboundService.getOrderById(doc.id)).status, 'COMPLETED');
      assert.equal((await getStock(allocations[1].batchId)).quantity.toString(), beforeDispatch);
      assert.equal(await prisma.stockMovement.count({ where: { referenceDoc: doc.documentNumber, type: 'OUTBOUND_DISPATCH' } }), 2);
    });

    await t.test('two workers cannot reserve the same last stock', async () => {
      const p = await product(); const b = await stock(p.id, 5, 20);
      const a = await order([{ productId: p.id, requestedQty: 5 }]);
      const c = await order([{ productId: p.id, requestedQty: 5 }]);
      const results = await Promise.allSettled([OutboundService.allocateOrder(a.id, user.id), OutboundService.allocateOrder(c.id, user.id)]);
      assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
      assert.equal((await getStock(b.id)).reservedQuantity.toString(), '5');
    });

    await t.test('adjustments and transfers preserve existing reservations', async () => {
      const p = await product(); const b = await stock(p.id, 5, 20);
      const doc = await order([{ productId: p.id, requestedQty: 3 }]);
      await OutboundService.allocateOrder(doc.id, user.id);
      await assert.rejects(StockService.adjust({ batchId: b.id, locationId: storage.id, newQuantity: 2, userId: user.id, reason: 'Test count' }), /зарезервований/);
      await assert.rejects(StockService.adjust({ batchId: b.id, locationId: storage.id, newQuantity: -1, userId: user.id, reason: 'Test count' }), /від’ємним/);
      await assert.rejects(StockService.transfer({ batchId: b.id, sourceLocationId: storage.id, targetLocationId: storage.id, quantity: 1, userId: user.id }), /іншу/);
      await assert.rejects(StockService.transfer({ batchId: b.id, sourceLocationId: storage.id, targetLocationId: target.id, quantity: 3, userId: user.id }), /Недостатньо/);
      await StockService.transfer({ batchId: b.id, sourceLocationId: storage.id, targetLocationId: target.id, quantity: 2, userId: user.id });
      assert.equal((await getStock(b.id)).quantity.toString(), '3');
      assert.equal((await getStock(b.id)).reservedQuantity.toString(), '3');
    });

    await t.test('receiving preserves the original lot and accepts a matching calendar expiry date', async () => {
      const p = await product();
      const doc = await InboundService.createOrder({ documentNumber: prefix + '-LOT', lines: [{ productId: p.id, expectedQty: 0.5 }, { productId: p.id, expectedQty: 1 }] });
      inboundIds.push(doc.id);
      const expiryDate = new Date(Date.now() + 30 * 86400000).toISOString();
      const payload = { lineId: doc.lines[0].id, batchNumber: prefix + '-LOT-1', expiryDate, receivedQty: 0.2, receivingLocationId: receiving.id, userId: user.id };
      const first = await InboundService.receiveLine(payload);
      await assert.rejects(InboundService.receiveLine({ ...payload, batchNumber: prefix + '-LOT-2' }), /іншою партією/);
      await assert.rejects(InboundService.receiveLine({ ...payload, expiryDate: new Date(Date.now() + 40 * 86400000).toISOString() }), /інший термін/);
      await assert.rejects(InboundService.receiveLine({ ...payload, receivedQty: -0.1 }), /додатною/);
      await assert.rejects(InboundService.receiveLine({ ...payload, receivedQty: 0.0001 }), /додатною/);
      await InboundService.receiveLine({ ...payload, receivedQty: 0.3, expiryDate: expiryDate.slice(0, 10) });
      assert.equal((await InboundService.getOrderById(doc.id)).status, 'IN_PROGRESS');
      await InboundService.receiveLine({ ...payload, lineId: doc.lines[1].id, batchNumber: prefix + '-LOT-2', receivedQty: 1 });
      assert.equal((await InboundService.getOrderById(doc.id)).status, 'COMPLETED');
      assert.equal((await prisma.stockItem.findUniqueOrThrow({ where: { batchId_locationId: { batchId: first.batch.id, locationId: receiving.id } } })).quantity.toString(), '0.5');
      assert.equal(await prisma.stockMovement.count({ where: { referenceDoc: doc.documentNumber } }), 3);
    });

    await t.test('invalid expiry, manufacture dates and inactive lots cannot be received', async () => {
      const p = await product(); const batch = await stock(p.id, 2, 30, 'QUARANTINE');
      const doc = await InboundService.createOrder({ documentNumber: prefix + '-INVALID-IN', lines: [{ productId: p.id, expectedQty: 1 }] });
      inboundIds.push(doc.id);
      const payload = { lineId: doc.lines[0].id, batchNumber: batch.batchNumber, expiryDate: batch.expiryDate.toISOString(), receivedQty: 1, receivingLocationId: receiving.id, userId: user.id };
      await assert.rejects(InboundService.receiveLine(payload), /карантинної/);
      await assert.rejects(InboundService.receiveLine({ ...payload, expiryDate: new Date(Date.now() - 86400000).toISOString() }), /майбутньому/);
      await assert.rejects(InboundService.receiveLine({ ...payload, manufactureDate: 'invalid-date' }), /виробництва/);
      await assert.rejects(InboundService.receiveLine({ ...payload, manufactureDate: new Date(Date.now() + 86400000).toISOString() }), /виробництва/);
      assert.equal((await InboundService.getOrderById(doc.id)).lines[0].receivedQty.toString(), '0');
      assert.equal(await prisma.stockMovement.count({ where: { referenceDoc: doc.documentNumber } }), 0);
    });

    await t.test('putaway and internal transfer produce distinct movement types', async () => {
      const p = await product(); const batch = await stock(p.id, 4, 30);
      const move = (sourceLocationId: string, targetLocationId: string) => StockService.transfer({ batchId: batch.id, sourceLocationId, targetLocationId, quantity: 1, userId: user.id });
      assert.equal((await move(storage.id, receiving.id)).type, 'INTERNAL_TRANSFER');
      assert.equal((await move(receiving.id, target.id)).type, 'PUTAWAY');
      assert.equal((await move(target.id, storage.id)).type, 'INTERNAL_TRANSFER');
      assert.equal((await getStock(batch.id)).quantity.toString(), '4');
    });

    await t.test('missing warehouse documents return not-found errors', async () => {
      const { ProductService } = await import('../src/services/product.service.js');
      const { BatchService } = await import('../src/services/batch.service.js');
      const { LocationService } = await import('../src/services/location.service.js');
      await Promise.all([ProductService.getById(randomUUID()), BatchService.getById(randomUUID()), LocationService.getById(randomUUID()), LocationService.getByBarcode(randomUUID()), InboundService.getOrderById(randomUUID())]
        .map((request) => assert.rejects(request, (error: any) => error.statusCode === 404)));
    });

    await t.test('partial receiving does not prematurely complete an order', async () => {
      const p = await product();
      const doc = await InboundService.createOrder({ documentNumber: prefix + '-IN', lines: [{ productId: p.id, expectedQty: 10 }] });
      inboundIds.push(doc.id);
      const payload = { lineId: doc.lines[0].id, batchNumber: prefix + '-IN-BATCH', expiryDate: new Date(Date.now() + 30 * 86400000).toISOString(), receivingLocationId: receiving.id, userId: user.id };
      await assert.rejects(InboundService.receiveLine({ ...payload, receivedQty: 11 }), /перевищує/);
      await InboundService.receiveLine({ ...payload, receivedQty: 6 });
      assert.equal((await InboundService.getOrderById(doc.id)).status, 'IN_PROGRESS');
      await assert.rejects(InboundService.receiveLine({ ...payload, receivedQty: 4, receivingLocationId: storage.id }), /зони приймання/);
      await InboundService.receiveLine({ ...payload, receivedQty: 4 });
      assert.equal((await InboundService.getOrderById(doc.id)).status, 'COMPLETED');
    });

    await t.test('decimal quantities remain exact through reservation and picking', async () => {
      const p = await product(); const b = await stock(p.id, 0.3, 20);
      const doc = await order([{ productId: p.id, requestedQty: 0.3 }]);
      const plan = await OutboundService.allocateOrder(doc.id, user.id);
      await pick(doc.id, plan.lines[0].allocations[0], 0.1);
      await pick(doc.id, plan.lines[0].allocations[0], 0.2);
      assert.equal((await OutboundService.getOrderById(doc.id)).lines[0].pickedQty.toString(), '0.3');
      assert.equal(await prisma.stockItem.count({ where: { batchId: b.id } }), 0);
    });

    await t.test('draft cancellation records the actor and reason and is repeatable', async () => {
      const p = await product();
      const doc = await order([{ productId: p.id, requestedQty: 2 }]);
      const cancelled = await OutboundService.cancelOrder(doc.id, user.id, '  Customer cancelled  ');
      assert.equal(cancelled.status, 'CANCELLED');
      assert.equal(cancelled.cancellationReason, 'Customer cancelled');
      assert.equal(cancelled.cancelledBy?.id, user.id);
      assert.ok(cancelled.cancelledAt);
      const repeated = await OutboundService.cancelOrder(doc.id, user.id, 'Customer cancelled');
      assert.equal(repeated.cancelledAt?.getTime(), cancelled.cancelledAt?.getTime());
      assert.equal(await prisma.stockMovement.count({ where: { referenceDoc: doc.documentNumber } }), 0);
      await assert.rejects(OutboundService.allocateOrder(doc.id, user.id), /лише для чернетки/);
      await assert.rejects(OutboundService.dispatchOrder(doc.id, user.id), /лише після/);
    });

    await t.test('cancellation releases only its own reservations without changing physical stock', async () => {
      const p = await product(); const b = await stock(p.id, 10, 20);
      const a = await order([{ productId: p.id, requestedQty: 4 }]);
      const other = await order([{ productId: p.id, requestedQty: 3 }]);
      await OutboundService.allocateOrder(a.id, user.id);
      await OutboundService.allocateOrder(other.id, user.id);
      await prisma.location.update({ where: { id: storage.id }, data: { isBlocked: true } });
      try {
        const cancelled = await OutboundService.cancelOrder(a.id, user.id, 'Cancelled delivery');
        assert.equal(cancelled.lines[0].allocations[0].releasedQty.toString(), '4');
        await OutboundService.cancelOrder(a.id, user.id, 'Cancelled delivery');
        assert.equal((await getStock(b.id)).quantity.toString(), '10');
        assert.equal((await getStock(b.id)).reservedQuantity.toString(), '3');
        assert.equal(await prisma.stockMovement.count({ where: { referenceDoc: a.documentNumber, type: 'RESERVATION_RELEASE' } }), 1);
      } finally { await prisma.location.update({ where: { id: storage.id }, data: { isBlocked: false } }); }
    });

    await t.test('partial picking is physically returned only after a separate confirmation', async () => {
      const { doc, allocation, batch } = await planned(5, 2);
      const cancelled = await OutboundService.cancelOrder(doc.id, user.id, 'Route cancelled');
      assert.equal((await getStock(batch.id)).quantity.toString(), '3');
      assert.equal((await getStock(batch.id)).reservedQuantity.toString(), '0');
      assert.equal(cancelled.lines[0].allocations[0].releasedQty.toString(), '3');
      assert.equal(cancelled.lines[0].allocations[0].returnedQty.toString(), '0');
      const payload = returnPayload(doc.id, allocation.id, 1);
      await OutboundService.returnStock(payload);
      await OutboundService.returnStock(payload);
      assert.equal((await getStock(batch.id)).quantity.toString(), '4');
      await assert.rejects(OutboundService.returnStock({ ...returnPayload(doc.id, allocation.id, 2) }), /перевищує/);
      await assert.rejects(OutboundService.returnStock({ ...payload, quantity: 2 }), /ID запиту/);
      await OutboundService.returnStock(returnPayload(doc.id, allocation.id, 1));
      const reloaded = await OutboundService.getOrderById(doc.id);
      assert.equal(reloaded.status, 'CANCELLED');
      assert.equal(reloaded.lines[0].pickedQty.toString(), '2');
      assert.equal(reloaded.lines[0].allocations[0].returnedQty.toString(), '2');
      assert.equal(reloaded.lines[0].allocations[0].returns.length, 2);
      assert.equal((await getStock(batch.id)).quantity.toString(), '5');
      assert.equal(await prisma.stockMovement.count({ where: { referenceDoc: doc.documentNumber, type: 'PICKING_RETURN' } }), 2);
      assert.equal(JSON.stringify(reloaded).includes('passwordHash'), false);
      await assert.rejects(pick(doc.id, allocation, 1), /Спочатку/);
    });

    await t.test('returning fully picked decimal stock recreates a deleted stock row exactly', async () => {
      const { doc, allocation, batch } = await planned(0.3, 0.3);
      assert.equal(await prisma.stockItem.count({ where: { batchId: batch.id } }), 0);
      await OutboundService.cancelOrder(doc.id, user.id, 'Return decimal stock');
      await OutboundService.returnStock(returnPayload(doc.id, allocation.id, 0.1));
      await OutboundService.returnStock(returnPayload(doc.id, allocation.id, 0.2));
      assert.equal((await getStock(batch.id)).quantity.toString(), '0.3');
      assert.equal((await getStock(batch.id)).reservedQuantity.toString(), '0');
      await assert.rejects(OutboundService.returnStock(returnPayload(doc.id, allocation.id, 0.001)), /перевищує/);
    });

    await t.test('customer returns require quarantine and are not available to FEFO', async () => {
      const { doc, allocation, batch, product: p } = await planned(2, 2);
      await OutboundService.dispatchOrder(doc.id, user.id);
      await assert.rejects(OutboundService.cancelOrder(doc.id, user.id, 'Cannot cancel shipment'), /не скасувати/);
      await assert.rejects(OutboundService.returnStock(returnPayload(doc.id, allocation.id, 1)), /карантинну/);
      const returned = await OutboundService.returnStock(returnPayload(doc.id, allocation.id, 1, quarantineLocation.id));
      assert.ok(returned.success);
      const row = await prisma.stockItem.findUniqueOrThrow({ where: { batchId_locationId: { batchId: batch.id, locationId: quarantineLocation.id } } });
      assert.equal(row.quantity.toString(), '1');
      assert.equal(row.reservedQuantity.toString(), '0');
      assert.equal((await OutboundService.getOrderById(doc.id)).status, 'COMPLETED');
      const next = await order([{ productId: p.id, requestedQty: 1 }]);
      await assert.rejects(OutboundService.allocateOrder(next.id, user.id), /Недостатньо/);
      assert.equal(await prisma.stockMovement.count({ where: { referenceDoc: doc.documentNumber, type: 'CUSTOMER_RETURN' } }), 1);
    });

    await t.test('return checks the order, state, destination and batch condition', async () => {
      const { doc, allocation, batch } = await planned(3, 2);
      const payload = returnPayload(doc.id, allocation.id, 1);
      await assert.rejects(OutboundService.returnStock(payload), /скасованого або відвантаженого/);
      await OutboundService.cancelOrder(doc.id, user.id, 'Need return');
      await assert.rejects(OutboundService.returnStock({ ...payload, orderId: randomUUID() }), /не належить/);
      await assert.rejects(OutboundService.returnStock({ ...payload, targetLocationId: receiving.id }), /Оберіть комірку/);
      await assert.rejects(OutboundService.returnStock({ ...payload, targetLocationId: randomUUID() }), /не існує/);
      await prisma.location.update({ where: { id: target.id }, data: { isBlocked: true } });
      try { await assert.rejects(OutboundService.returnStock({ ...payload, targetLocationId: target.id }), /заблокована/); }
      finally { await prisma.location.update({ where: { id: target.id }, data: { isBlocked: false } }); }
      await prisma.batch.update({ where: { id: batch.id }, data: { expiryDate: new Date(Date.now() - 86400000) } });
      await assert.rejects(OutboundService.returnStock(payload), /карантинну/);
      await OutboundService.returnStock({ ...payload, targetLocationId: quarantineLocation.id });
      // Retrying a confirmed request remains successful even if its destination was later blocked.
      await prisma.location.update({ where: { id: quarantineLocation.id }, data: { isBlocked: true } });
      try { await OutboundService.returnStock({ ...payload, targetLocationId: quarantineLocation.id }); }
      finally { await prisma.location.update({ where: { id: quarantineLocation.id }, data: { isBlocked: false } }); }
    });

    await t.test('cancellation rolls back all releases when one reservation is inconsistent', async () => {
      const a = await product(); const b = await product();
      const firstBatch = await stock(a.id, 4, 20); const secondBatch = await stock(b.id, 4, 20);
      const doc = await order([{ productId: a.id, requestedQty: 2 }, { productId: b.id, requestedQty: 2 }]);
      await OutboundService.allocateOrder(doc.id, user.id);
      await prisma.stockItem.update({ where: { batchId_locationId: { batchId: secondBatch.id, locationId: storage.id } }, data: { reservedQuantity: 0 } });
      await assert.rejects(OutboundService.cancelOrder(doc.id, user.id, 'Atomic cancellation'), /потрібна звірка/);
      assert.equal((await getStock(firstBatch.id)).reservedQuantity.toString(), '2');
      const reloaded = await OutboundService.getOrderById(doc.id);
      assert.equal(reloaded.status, 'IN_PROGRESS');
      assert.ok(reloaded.lines.every((line) => line.allocations.every((a) => a.releasedQty.isZero())));
      assert.equal(await prisma.stockMovement.count({ where: { referenceDoc: doc.documentNumber, type: 'RESERVATION_RELEASE' } }), 0);
    });

    await t.test('concurrent picking and cancellation leave no stranded or negative reserve', async () => {
      const { doc, allocation, batch } = await planned();
      const [cancelled] = await Promise.allSettled([
        OutboundService.cancelOrder(doc.id, user.id, 'Concurrent cancellation'), pick(doc.id, allocation, 2),
      ]);
      assert.equal(cancelled.status, 'fulfilled');
      const reloaded = await OutboundService.getOrderById(doc.id);
      const a = reloaded.lines[0].allocations[0];
      assert.equal(reloaded.status, 'CANCELLED');
      assert.ok(a.pickedQty.plus(a.releasedQty).equals(a.allocatedQty));
      assert.ok((await getStock(batch.id)).quantity.equals(new Decimal(5).minus(a.pickedQty)));
      assert.equal((await getStock(batch.id)).reservedQuantity.toString(), '0');
    });

    await t.test('concurrent returns cannot over-return and replaying a request does not double stock', async () => {
      const { doc, allocation, batch } = await planned(5, 5);
      await OutboundService.cancelOrder(doc.id, user.id, 'Concurrent returns');
      const results = await Promise.allSettled([
        OutboundService.returnStock(returnPayload(doc.id, allocation.id, 4)),
        OutboundService.returnStock(returnPayload(doc.id, allocation.id, 4)),
      ]);
      assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
      assert.equal((await getStock(batch.id)).quantity.toString(), '4');
      const final = returnPayload(doc.id, allocation.id, 1);
      const duplicate = await Promise.all([OutboundService.returnStock(final), OutboundService.returnStock(final)]);
      assert.equal(duplicate[0].id, duplicate[1].id);
      assert.equal((await getStock(batch.id)).quantity.toString(), '5');
      assert.equal(await prisma.outboundReturn.count({ where: { allocationId: allocation.id } }), 2);
      assert.equal(await prisma.stockMovement.count({ where: { referenceDoc: doc.documentNumber, type: 'PICKING_RETURN' } }), 2);
    });

    await t.test('concurrent cancellation and dispatch cannot both complete', async () => {
      const { doc } = await planned(1, 1);
      const results = await Promise.allSettled([
        OutboundService.cancelOrder(doc.id, user.id, 'Concurrent dispatch cancellation'),
        OutboundService.dispatchOrder(doc.id, user.id),
      ]);
      assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
      assert.ok(['CANCELLED', 'COMPLETED'].includes((await OutboundService.getOrderById(doc.id)).status));
    });

    await t.test('quality holds prevent moving or adjusting quarantined returns around inspection', async () => {
      const { batch, returnId } = await qualityCase();
      const queued = (await QualityService.getReturns()).find((item) => item.id === returnId)!;
      assert.ok(queued.qualityRequired);
      assert.equal(queued.approvedQty.toString(), '0');
      assert.equal(JSON.stringify(queued).includes('passwordHash'), false);
      const current = (await StockService.getCurrentStock(undefined, quarantineLocation.id)).find((item) => item.batchId === batch.id)!;
      assert.equal(current.qualityHeldQuantity.toString(), '5');
      await assert.rejects(StockService.transfer({ batchId: batch.id, sourceLocationId: quarantineLocation.id, targetLocationId: storage.id, quantity: 1, userId: user.id }), /контролю якості/);
      await assert.rejects(StockService.adjust({ batchId: batch.id, locationId: quarantineLocation.id, newQuantity: 4, userId: user.id, reason: 'Cannot remove QC stock' }), /контролю якості/);
      // An independently counted surplus of the same batch is not part of the held return.
      await StockService.adjust({ batchId: batch.id, locationId: quarantineLocation.id, newQuantity: 7, userId: user.id, reason: 'Verified unheld surplus' });
      await StockService.transfer({ batchId: batch.id, sourceLocationId: quarantineLocation.id, targetLocationId: storage.id, quantity: 2, userId: user.id });
      assert.equal((await quarantineStock(batch.id)).quantity.toString(), '5');
    });

    await t.test('quality approval atomically releases the inspected stock and makes it FEFO available', async () => {
      const { batch, product: p, returnId, doc } = await qualityCase(3);
      await QualityService.inspect(qualityPayload(returnId, 3));
      assert.equal(await prisma.stockItem.count({ where: { batchId: batch.id, locationId: quarantineLocation.id } }), 0);
      assert.equal((await getStock(batch.id)).quantity.toString(), '3');
      assert.equal((await getStock(batch.id)).reservedQuantity.toString(), '0');
      const reviewed = await prisma.outboundReturn.findUniqueOrThrow({ where: { id: returnId }, include: { qualityInspections: true } });
      assert.equal(reviewed.approvedQty.toString(), '3');
      assert.equal(reviewed.qualityInspections.length, 1);
      assert.ok(reviewed.qualityInspections[0].identityMatched);
      const next = await order([{ productId: p.id, requestedQty: 3 }]);
      await OutboundService.allocateOrder(next.id, user.id);
      assert.equal((await getStock(batch.id)).reservedQuantity.toString(), '3');
      assert.equal(await prisma.stockMovement.count({ where: { referenceDoc: doc.documentNumber, type: 'RETURN_QUALITY_RELEASE' } }), 1);
    });

    await t.test('partial approval and rejection keep only the rejected and unchecked quantity held', async () => {
      const { batch, returnId } = await qualityCase();
      await QualityService.inspect(qualityPayload(returnId, 2));
      await QualityService.inspect({ ...qualityPayload(returnId, 1, 'REJECT'), checks: { identityMatched: true, packagingIntact: false, conditionAcceptable: false } });
      let reviewed = await prisma.outboundReturn.findUniqueOrThrow({ where: { id: returnId } });
      assert.equal(reviewed.approvedQty.toString(), '2');
      assert.equal(reviewed.rejectedQty.toString(), '1');
      assert.equal((await getStock(batch.id)).quantity.toString(), '2');
      assert.equal((await quarantineStock(batch.id)).quantity.toString(), '3');
      await QualityService.inspect(qualityPayload(returnId, 2, 'REJECT'));
      reviewed = await prisma.outboundReturn.findUniqueOrThrow({ where: { id: returnId } });
      assert.ok(reviewed.approvedQty.plus(reviewed.rejectedQty).equals(reviewed.quantity));
      const held = (await StockService.getCurrentStock(undefined, quarantineLocation.id)).find((item) => item.batchId === batch.id)!;
      assert.equal(held.qualityHeldQuantity.toString(), '3');
      await assert.rejects(StockService.transfer({ batchId: batch.id, sourceLocationId: quarantineLocation.id, targetLocationId: target.id, quantity: 1, userId: user.id }), /контролю якості/);
      await assert.rejects(QualityService.inspect(qualityPayload(returnId, 1)), /неперевірений залишок/);
      assert.equal((await prisma.batch.findUniqueOrThrow({ where: { id: batch.id } })).status, 'ACTIVE');
    });

    await t.test('quality decisions require valid checks, destinations and usable batches', async () => {
      const { returnId, batch } = await qualityCase();
      const payload = qualityPayload(returnId, 1);
      await assert.rejects(QualityService.inspect({ ...payload, checks: { ...payload.checks, packagingIntact: false } }), /всі перевірки/);
      await assert.rejects(QualityService.inspect({ ...payload, targetLocationId: receiving.id }), /комірку зберігання/);
      await assert.rejects(QualityService.inspect({ ...payload, targetLocationId: quarantineLocation.id }), /комірку зберігання/);
      await assert.rejects(QualityService.inspect({ ...payload, targetLocationId: randomUUID() }), /комірку зберігання/);
      await assert.rejects(QualityService.inspect({ ...qualityPayload(returnId, 1, 'REJECT'), targetLocationId: storage.id }), /залишається в карантині/);
      await prisma.location.update({ where: { id: storage.id }, data: { isBlocked: true } });
      try { await assert.rejects(QualityService.inspect(payload), /комірку зберігання/); }
      finally { await prisma.location.update({ where: { id: storage.id }, data: { isBlocked: false } }); }
      await prisma.location.update({ where: { id: quarantineLocation.id }, data: { isBlocked: true } });
      try { await assert.rejects(QualityService.inspect(payload), /комірка заблокована/); }
      finally { await prisma.location.update({ where: { id: quarantineLocation.id }, data: { isBlocked: false } }); }
      await prisma.batch.update({ where: { id: batch.id }, data: { status: 'QUARANTINE' } });
      await assert.rejects(QualityService.inspect(payload), /активної непростроченої/);
      await prisma.batch.update({ where: { id: batch.id }, data: { status: 'ACTIVE', expiryDate: new Date(Date.now() - 86400000) } });
      await assert.rejects(QualityService.inspect(payload), /активної непростроченої/);
      await QualityService.inspect(qualityPayload(returnId, 1, 'REJECT'));
    });

    await t.test('quality rejects unknown or nonquarantined returns and missing physical stock', async () => {
      await assert.rejects(QualityService.inspect(qualityPayload(randomUUID(), 1)), /не знайдено/);
      const direct = await planned(2, 2);
      await OutboundService.cancelOrder(direct.doc.id, user.id, 'Return to storage');
      const payload = returnPayload(direct.doc.id, direct.allocation.id, 2);
      await OutboundService.returnStock(payload);
      await assert.rejects(QualityService.inspect(qualityPayload(payload.requestId, 1)), /не перебуває/);
      const { returnId, batch } = await qualityCase();
      await prisma.stockItem.update({ where: { batchId_locationId: { batchId: batch.id, locationId: quarantineLocation.id } }, data: { quantity: 4 } });
      await assert.rejects(QualityService.inspect(qualityPayload(returnId, 1)), /Потрібна звірка/);
      assert.equal((await prisma.outboundReturn.findUniqueOrThrow({ where: { id: returnId } })).approvedQty.toString(), '0');
    });

    await t.test('replayed quality requests are idempotent and changed payloads are rejected', async () => {
      const { returnId, batch } = await qualityCase();
      const payload = qualityPayload(returnId, 1);
      await QualityService.inspect(payload);
      await prisma.location.update({ where: { id: storage.id }, data: { isBlocked: true } });
      try { await QualityService.inspect(payload); }
      finally { await prisma.location.update({ where: { id: storage.id }, data: { isBlocked: false } }); }
      await assert.rejects(QualityService.inspect({ ...payload, quantity: 2 }), /ID запиту/);
      assert.equal((await getStock(batch.id)).quantity.toString(), '1');
      assert.equal(await prisma.returnQualityInspection.count({ where: { returnId } }), 1);
    });

    await t.test('quality changes roll back stock and counters if audit creation fails', async () => {
      const { returnId, batch, doc } = await qualityCase();
      await assert.rejects(QualityService.inspect({ ...qualityPayload(returnId, 2), inspectorId: randomUUID() }));
      assert.equal((await quarantineStock(batch.id)).quantity.toString(), '5');
      assert.equal(await prisma.stockItem.count({ where: { batchId: batch.id, locationId: storage.id } }), 0);
      assert.equal((await prisma.outboundReturn.findUniqueOrThrow({ where: { id: returnId } })).approvedQty.toString(), '0');
      assert.equal(await prisma.returnQualityInspection.count({ where: { returnId } }), 0);
      assert.equal(await prisma.stockMovement.count({ where: { referenceDoc: doc.documentNumber, type: 'RETURN_QUALITY_RELEASE' } }), 0);
    });

    await t.test('concurrent approval and rejection cannot review the same units twice', async () => {
      const { returnId } = await qualityCase();
      const results = await Promise.allSettled([QualityService.inspect(qualityPayload(returnId, 4)), QualityService.inspect(qualityPayload(returnId, 4, 'REJECT'))]);
      assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
      const reviewed = await prisma.outboundReturn.findUniqueOrThrow({ where: { id: returnId } });
      assert.equal(reviewed.approvedQty.plus(reviewed.rejectedQty).toString(), '4');
      const final = qualityPayload(returnId, 1);
      await Promise.all([QualityService.inspect(final), QualityService.inspect(final)]);
      assert.equal(await prisma.returnQualityInspection.count({ where: { returnId } }), 2);
    });

    await t.test('returns sharing one batch and quarantine cell can be released independently', async () => {
      const fixture = await planned(5, 5);
      await OutboundService.dispatchOrder(fixture.doc.id, user.id);
      const first = returnPayload(fixture.doc.id, fixture.allocation.id, 2, quarantineLocation.id);
      const second = returnPayload(fixture.doc.id, fixture.allocation.id, 3, quarantineLocation.id);
      await OutboundService.returnStock(first); await OutboundService.returnStock(second);
      await Promise.all([QualityService.inspect(qualityPayload(first.requestId, 2)), QualityService.inspect(qualityPayload(second.requestId, 3))]);
      assert.equal((await getStock(fixture.batch.id)).quantity.toString(), '5');
      assert.equal(await prisma.stockItem.count({ where: { batchId: fixture.batch.id, locationId: quarantineLocation.id } }), 0);
      assert.equal((await prisma.outboundReturn.findUniqueOrThrow({ where: { id: first.requestId } })).approvedQty.toString(), '2');
      assert.equal((await prisma.outboundReturn.findUniqueOrThrow({ where: { id: second.requestId } })).approvedQty.toString(), '3');
    });

    await t.test('concurrent generic transfer cannot bypass an ongoing quality release', async () => {
      const { returnId, batch } = await qualityCase();
      const results = await Promise.allSettled([
        QualityService.inspect(qualityPayload(returnId, 3)),
        StockService.transfer({ batchId: batch.id, sourceLocationId: quarantineLocation.id, targetLocationId: target.id, quantity: 1, userId: user.id }),
      ]);
      assert.equal(results[0].status, 'fulfilled'); assert.equal(results[1].status, 'rejected');
      assert.equal((await getStock(batch.id)).quantity.toString(), '3');
      assert.equal((await quarantineStock(batch.id)).quantity.toString(), '2');
    });

    await t.test('partial quality decisions preserve exact decimal quantities', async () => {
      const { returnId, batch } = await qualityCase(0.3);
      await QualityService.inspect(qualityPayload(returnId, 0.1));
      await QualityService.inspect(qualityPayload(returnId, 0.1, 'REJECT'));
      await QualityService.inspect(qualityPayload(returnId, 0.1));
      assert.equal((await getStock(batch.id)).quantity.toString(), '0.2');
      assert.equal((await quarantineStock(batch.id)).quantity.toString(), '0.1');
      const reviewed = await prisma.outboundReturn.findUniqueOrThrow({ where: { id: returnId } });
      assert.equal(reviewed.approvedQty.toString(), '0.2'); assert.equal(reviewed.rejectedQty.toString(), '0.1');
    });

    await t.test('write-off removes only rejected stock and keeps approved and pending quantities intact', async () => {
      const { returnId, batch, doc } = await qualityCase();
      await QualityService.inspect(qualityPayload(returnId, 1));
      await QualityService.inspect(qualityPayload(returnId, 2, 'REJECT'));
      const payload = writeOffPayload(returnId, 2);
      await QualityService.writeOff(payload);
      const returned = await prisma.outboundReturn.findUniqueOrThrow({ where: { id: returnId } });
      assert.equal(returned.writtenOffQty.toString(), '2');
      assert.equal(returned.rejectedQty.toString(), '2');
      assert.equal(returned.approvedQty.toString(), '1');
      assert.equal(returned.quantity.minus(returned.approvedQty).minus(returned.rejectedQty).toString(), '2');
      assert.equal((await getStock(batch.id)).quantity.toString(), '1');
      assert.equal((await quarantineStock(batch.id)).quantity.toString(), '2');
      const current = (await StockService.getCurrentStock(undefined, quarantineLocation.id)).find((item) => item.batchId === batch.id)!;
      assert.equal(current.qualityHeldQuantity.toString(), '2');
      const movement = await prisma.stockMovement.findFirstOrThrow({ where: { referenceDoc: doc.documentNumber, type: 'WRITE_OFF' } });
      assert.equal(movement.quantity.toString(), '2');
      assert.equal(movement.sourceLocId, quarantineLocation.id); assert.equal(movement.targetLocId, null);
      assert.equal(movement.userId, user.id); assert.equal(movement.note, payload.reason);
      assert.equal(movement.id, payload.requestId);
      assert.equal((await prisma.batch.findUniqueOrThrow({ where: { id: batch.id } })).status, 'ACTIVE');
      await assert.rejects(QualityService.writeOff(writeOffPayload(returnId, 1)), /відхилений залишок/);
    });

    await t.test('full write-off deletes an empty quarantine stock row and preserves its history', async () => {
      const { returnId, batch } = await qualityCase(3);
      await QualityService.inspect(qualityPayload(returnId, 3, 'REJECT'));
      await QualityService.writeOff(writeOffPayload(returnId, 1));
      await QualityService.writeOff(writeOffPayload(returnId, 2));
      assert.equal(await prisma.stockItem.count({ where: { batchId: batch.id } }), 0);
      const returned = (await QualityService.getReturns()).find((item) => item.id === returnId)!;
      assert.equal(returned.writtenOffQty.toString(), '3');
      assert.equal(returned.writeOffs.length, 2);
      assert.ok(returned.writeOffs.every((entry) => entry.user.id === user.id && entry.reason.length > 0));
      assert.equal(JSON.stringify(returned).includes('passwordHash'), false);
      await assert.rejects(QualityService.writeOff(writeOffPayload(returnId, 0.001)), /відхилений залишок/);
    });

    await t.test('write-off rejects unchecked, approved, nonquarantined and unknown returns', async () => {
      const { returnId } = await qualityCase();
      await assert.rejects(QualityService.writeOff(writeOffPayload(returnId, 1)), /відхилений залишок/);
      await QualityService.inspect(qualityPayload(returnId, 5));
      await assert.rejects(QualityService.writeOff(writeOffPayload(returnId, 1)), /відхилений залишок/);
      await assert.rejects(QualityService.writeOff(writeOffPayload(randomUUID(), 1)), /не знайдено/);
      const direct = await planned(1, 1);
      await OutboundService.cancelOrder(direct.doc.id, user.id, 'Direct return');
      const payload = returnPayload(direct.doc.id, direct.allocation.id, 1);
      await OutboundService.returnStock(payload);
      await assert.rejects(QualityService.writeOff(writeOffPayload(payload.requestId, 1)), /лише з карантину/);
    });

    await t.test('write-off checks physical stock and location blocks but permits expired rejected goods', async () => {
      const { returnId, batch } = await qualityCase();
      await QualityService.inspect(qualityPayload(returnId, 5, 'REJECT'));
      await prisma.batch.update({ where: { id: batch.id }, data: { status: 'EXPIRED', expiryDate: new Date(Date.now() - 86400000) } });
      await prisma.location.update({ where: { id: quarantineLocation.id }, data: { isBlocked: true } });
      try { await assert.rejects(QualityService.writeOff(writeOffPayload(returnId, 1)), /комірка заблокована/); }
      finally { await prisma.location.update({ where: { id: quarantineLocation.id }, data: { isBlocked: false } }); }
      await prisma.stockItem.update({ where: { batchId_locationId: { batchId: batch.id, locationId: quarantineLocation.id } }, data: { quantity: 4 } });
      await assert.rejects(QualityService.writeOff(writeOffPayload(returnId, 1)), /потрібна звірка/);
      assert.equal((await prisma.outboundReturn.findUniqueOrThrow({ where: { id: returnId } })).writtenOffQty.toString(), '0');
      await prisma.stockItem.update({ where: { batchId_locationId: { batchId: batch.id, locationId: quarantineLocation.id } }, data: { quantity: 5 } });
      await QualityService.writeOff(writeOffPayload(returnId, 1));
      assert.equal((await quarantineStock(batch.id)).quantity.toString(), '4');
    });

    await t.test('write-off in a shared quarantine cell preserves other returns and releases their holds correctly', async () => {
      const fixture = await planned(5, 5);
      await OutboundService.dispatchOrder(fixture.doc.id, user.id);
      const first = returnPayload(fixture.doc.id, fixture.allocation.id, 2, quarantineLocation.id);
      const second = returnPayload(fixture.doc.id, fixture.allocation.id, 3, quarantineLocation.id);
      await OutboundService.returnStock(first); await OutboundService.returnStock(second);
      await QualityService.inspect(qualityPayload(first.requestId, 2, 'REJECT'));
      await QualityService.inspect(qualityPayload(second.requestId, 1, 'REJECT'));
      await QualityService.writeOff(writeOffPayload(first.requestId, 2));
      assert.equal((await quarantineStock(fixture.batch.id)).quantity.toString(), '3');
      assert.equal((await prisma.outboundReturn.findUniqueOrThrow({ where: { id: second.requestId } })).writtenOffQty.toString(), '0');
      await assert.rejects(QualityService.writeOff(writeOffPayload(first.requestId, 1)), /відхилений залишок/);
      await QualityService.writeOff(writeOffPayload(second.requestId, 1));
      await assert.rejects(StockService.transfer({ batchId: fixture.batch.id, sourceLocationId: quarantineLocation.id, targetLocationId: target.id, quantity: 1, userId: user.id }), /контролю якості/);
      await QualityService.inspect(qualityPayload(second.requestId, 2));
      assert.equal((await getStock(fixture.batch.id)).quantity.toString(), '2');
      assert.equal(await prisma.stockItem.count({ where: { batchId: fixture.batch.id, locationId: quarantineLocation.id } }), 0);
    });

    await t.test('duplicate write-off requests do not double stock deductions and changed UUID payloads fail', async () => {
      const { returnId, batch, doc } = await qualityCase(3);
      await QualityService.inspect(qualityPayload(returnId, 3, 'REJECT'));
      const payload = writeOffPayload(returnId, 1);
      const repeated = await Promise.all([QualityService.writeOff(payload), QualityService.writeOff(payload)]);
      assert.equal(repeated[0].id, repeated[1].id);
      await assert.rejects(QualityService.writeOff({ ...payload, quantity: 2 }), /ID запиту/);
      await assert.rejects(QualityService.writeOff({ ...payload, reason: 'Different reason' }), /ID запиту/);
      await assert.rejects(QualityService.writeOff({ ...payload, returnId: randomUUID() }), /ID запиту/);
      await prisma.location.update({ where: { id: quarantineLocation.id }, data: { isBlocked: true } });
      try { await QualityService.writeOff(payload); }
      finally { await prisma.location.update({ where: { id: quarantineLocation.id }, data: { isBlocked: false } }); }
      assert.equal((await quarantineStock(batch.id)).quantity.toString(), '2');
      assert.equal(await prisma.returnWriteOff.count({ where: { returnId } }), 1);
      assert.equal(await prisma.stockMovement.count({ where: { referenceDoc: doc.documentNumber, type: 'WRITE_OFF' } }), 1);
    });

    await t.test('concurrent independent requests cannot write off the same rejected units twice', async () => {
      const { returnId, batch } = await qualityCase();
      await QualityService.inspect(qualityPayload(returnId, 5, 'REJECT'));
      const results = await Promise.allSettled([QualityService.writeOff(writeOffPayload(returnId, 4)), QualityService.writeOff(writeOffPayload(returnId, 4))]);
      assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
      assert.equal((await quarantineStock(batch.id)).quantity.toString(), '1');
      assert.equal((await prisma.outboundReturn.findUniqueOrThrow({ where: { id: returnId } })).writtenOffQty.toString(), '4');
      assert.equal(await prisma.returnWriteOff.count({ where: { returnId } }), 1);
    });

    await t.test('concurrent rejection and write-off retain correct reviewed and held quantities', async () => {
      const { returnId, batch } = await qualityCase();
      await QualityService.inspect(qualityPayload(returnId, 2, 'REJECT'));
      await Promise.all([QualityService.writeOff(writeOffPayload(returnId, 2)), QualityService.inspect(qualityPayload(returnId, 3, 'REJECT'))]);
      const returned = await prisma.outboundReturn.findUniqueOrThrow({ where: { id: returnId } });
      assert.equal(returned.rejectedQty.toString(), '5'); assert.equal(returned.writtenOffQty.toString(), '2');
      assert.equal((await quarantineStock(batch.id)).quantity.toString(), '3');
      const stock = (await StockService.getCurrentStock(undefined, quarantineLocation.id)).find((item) => item.batchId === batch.id)!;
      assert.equal(stock.qualityHeldQuantity.toString(), '3');
    });

    await t.test('failed write-off audit persistence rolls back stock, counters and records', async () => {
      const { returnId, batch, doc } = await qualityCase();
      await QualityService.inspect(qualityPayload(returnId, 5, 'REJECT'));
      await assert.rejects(QualityService.writeOff({ ...writeOffPayload(returnId, 2), userId: randomUUID() }));
      assert.equal((await quarantineStock(batch.id)).quantity.toString(), '5');
      assert.equal((await prisma.outboundReturn.findUniqueOrThrow({ where: { id: returnId } })).writtenOffQty.toString(), '0');
      assert.equal(await prisma.returnWriteOff.count({ where: { returnId } }), 0);
      assert.equal(await prisma.stockMovement.count({ where: { referenceDoc: doc.documentNumber, type: 'WRITE_OFF' } }), 0);
    });

    await t.test('fractional write-offs remain exact and release all holds when complete', async () => {
      const { returnId, batch } = await qualityCase(0.3);
      await QualityService.inspect(qualityPayload(returnId, 0.3, 'REJECT'));
      await QualityService.writeOff(writeOffPayload(returnId, 0.1));
      assert.equal((await quarantineStock(batch.id)).quantity.toString(), '0.2');
      await QualityService.writeOff(writeOffPayload(returnId, 0.2));
      assert.equal((await prisma.outboundReturn.findUniqueOrThrow({ where: { id: returnId } })).writtenOffQty.toString(), '0.3');
      assert.equal(await prisma.stockItem.count({ where: { batchId: batch.id } }), 0);
      assert.equal(await prisma.returnWriteOff.count({ where: { returnId } }), 2);
    });

    await t.test('API schemas reject excess precision and invalid adjustments, returns, quality or write-off data', () => {
      const ids = { lineId: randomUUID(), batchId: randomUUID(), locationId: randomUUID() };
      assert.equal(OutboundPickLineSchema.safeParse({ ...ids, pickedQty: 0.0001 }).success, false);
      assert.equal(OutboundPickLineSchema.safeParse({ ...ids, pickedQty: 1.001 }).success, true);
      assert.equal(StockAdjustSchema.safeParse({ ...ids, newQuantity: -1, reason: 'test' }).success, false);
      assert.equal(StockAdjustSchema.safeParse({ ...ids, newQuantity: 0, reason: '   ' }).success, false);
      assert.equal(new Decimal('0.1').plus('0.2').toString(), '0.3');
      assert.equal(OutboundCancelSchema.safeParse({ reason: '  ' }).success, false);
      const returned = returnPayload(randomUUID(), randomUUID(), 1);
      assert.equal(OutboundReturnSchema.safeParse(returned).success, true);
      assert.equal(OutboundReturnSchema.safeParse({ ...returned, quantity: 0.0001 }).success, false);
      assert.equal(OutboundReturnSchema.safeParse({ ...returned, quantity: -1 }).success, false);
      assert.equal(OutboundReturnSchema.safeParse({ ...returned, requestId: 'bad-id' }).success, false);
      const inspection = qualityPayload(randomUUID(), 1);
      assert.equal(ReturnQualityInspectionSchema.safeParse(inspection).success, true);
      assert.equal(ReturnQualityInspectionSchema.safeParse({ ...inspection, quantity: 0.0001 }).success, false);
      assert.equal(ReturnQualityInspectionSchema.safeParse({ ...inspection, checks: {} }).success, false);
      assert.equal(ReturnQualityInspectionSchema.safeParse({ ...inspection, decision: 'UNKNOWN' }).success, false);
      assert.equal(ReturnQualityInspectionSchema.safeParse({ ...inspection, note: '  ' }).success, false);
      const writeOff = writeOffPayload(randomUUID(), 1);
      assert.equal(ReturnWriteOffSchema.safeParse(writeOff).success, true);
      assert.equal(ReturnWriteOffSchema.safeParse({ ...writeOff, quantity: 0.0001 }).success, false);
      assert.equal(ReturnWriteOffSchema.safeParse({ ...writeOff, quantity: 0 }).success, false);
      assert.equal(ReturnWriteOffSchema.safeParse({ ...writeOff, reason: '  ' }).success, false);
      assert.equal(ReturnWriteOffSchema.safeParse({ ...writeOff, reason: 'x'.repeat(1001) }).success, false);
      assert.equal(ReturnWriteOffSchema.safeParse({ ...writeOff, requestId: 'invalid' }).success, false);
    });
  } finally {
    await cleanup(prisma, user.id, productIds, outboundIds, inboundIds, [storage.id, receiving.id, target.id, quarantineLocation.id]);
    await prisma.$disconnect();
  }
});

async function cleanup(prisma: PrismaClient, userId: string, productIds: string[], outboundIds: string[], inboundIds: string[], locationIds: string[]) {
  await prisma.stockMovement.deleteMany({ where: { userId } });
  await prisma.outboundOrder.deleteMany({ where: { id: { in: outboundIds } } });
  await prisma.inboundOrder.deleteMany({ where: { id: { in: inboundIds } } });
  await prisma.stockItem.deleteMany({ where: { batch: { productId: { in: productIds } } } });
  await prisma.batch.deleteMany({ where: { productId: { in: productIds } } });
  await prisma.product.deleteMany({ where: { id: { in: productIds } } });
  await prisma.location.deleteMany({ where: { id: { in: locationIds } } });
  await prisma.user.delete({ where: { id: userId } });
}
