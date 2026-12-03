import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import type { BatchStatus, ZoneType } from '@prisma/client';

const testUrl = process.env.TEST_DATABASE_URL;
if (!testUrl || !new URL(testUrl).pathname.endsWith('_test')) {
  throw new Error('TEST_DATABASE_URL must point to a separate database ending in _test');
}
process.env.DATABASE_URL = testUrl;

test('stock disposal, replenishment and complete movement history', async (t) => {
  const { prisma } = await import('../src/config/index.js');
  const { StockService } = await import('../src/services/stock.service.js');
  const { InboundService } = await import('../src/services/inbound.service.js');
  const { OutboundService } = await import('../src/services/outbound.service.js');
  const { QualityService } = await import('../src/services/quality.service.js');
  const { MovementService } = await import('../src/services/movement.service.js');
  const { StockWriteOffSchema, MovementQuerySchema } = await import('../src/schemas/index.js');
  const prefix = 'ops-' + randomUUID();
  const productIds: string[] = [], outboundIds: string[] = [], inboundIds: string[] = [], locationIds: string[] = [];
  const user = await prisma.user.create({ data: { email: prefix + '@wms.test', fullName: prefix + ' Працівник', role: 'ADMIN', passwordHash: 'not-used' } });
  const location = async (zone: ZoneType, isBlocked = false) => {
    const code = prefix + '-' + locationIds.length;
    const row = await prisma.location.create({ data: { zone, isBlocked, code, barcode: code } });
    locationIds.push(row.id); return row;
  };
  const storage = await location('STORAGE'), picking = await location('PICKING'), receiving = await location('RECEIVING');
  const quarantine = await location('QUARANTINE'), blocked = await location('STORAGE', true), shipping = await location('SHIPPING');
  const product = async (minStock = 0) => {
    const sku = prefix + '-' + productIds.length;
    const row = await prisma.product.create({ data: { sku, name: 'Тестовий товар ' + sku, barcode: 'BAR-' + sku, minStock } });
    productIds.push(row.id); return row;
  };
  const batch = async (productId: string, quantity: number, locationId = storage.id, days = 30, status: BatchStatus = 'ACTIVE') => {
    const row = await prisma.batch.create({ data: { productId, batchNumber: 'LOT-' + randomUUID(), status, expiryDate: new Date(Date.now() + days * 86400000) } });
    await prisma.stockItem.create({ data: { batchId: row.id, locationId, quantity } }); return row;
  };
  const outbound = async (productId: string, requestedQty: number) => {
    const row = await OutboundService.createOrder({ documentNumber: prefix + '-OUT-' + outboundIds.length, lines: [{ productId, requestedQty }] });
    outboundIds.push(row.id); return row;
  };
  const inbound = async (productId: string, expectedQty: number) => {
    const row = await InboundService.createOrder({ documentNumber: prefix + '-IN-' + inboundIds.length, lines: [{ productId, expectedQty }] });
    inboundIds.push(row.id); return row;
  };
  const writeOff = (batchId: string, quantity: number, locationId = storage.id) => ({
    requestId: randomUUID(), batchId, locationId, quantity, reason: 'Товар фізично вилучено через пошкодження', userId: user.id,
  });
  const current = (batchId: string, locationId = storage.id) => prisma.stockItem.findUniqueOrThrow({ where: { batchId_locationId: { batchId, locationId } } });
  try {
    await t.test('partial and full expired stock disposal keep exact quantities and a reasoned audit record', async () => {
      const p = await product(), b = await batch(p.id, 0.3, storage.id, -3, 'EXPIRED');
      const payload = writeOff(b.id, 0.1);
      const event = await StockService.writeOff({ ...payload, reason: '  Закінчився термін придатності  ' });
      assert.equal(event.id, payload.requestId); assert.equal(event.type, 'WRITE_OFF');
      assert.equal(event.note, 'Закінчився термін придатності'); assert.equal(event.userId, user.id);
      assert.equal(event.referenceDoc, 'WO-' + payload.requestId); assert.equal(event.sourceLocId, storage.id); assert.equal(event.targetLocId, null);
      assert.equal((await current(b.id)).quantity.toString(), '0.2');
      const full = writeOff(b.id, 0.2); await StockService.writeOff(full); await StockService.writeOff(full);
      assert.equal(await prisma.stockItem.count({ where: { batchId: b.id } }), 0);
      assert.equal(await prisma.stockMovement.count({ where: { batchId: b.id } }), 2);
    });

    await t.test('generic disposal preserves reservations and cannot consume any quality-held return', async () => {
      const p = await product(), b = await batch(p.id, 8);
      const order = await outbound(p.id, 5); await OutboundService.allocateOrder(order.id, user.id);
      await StockService.writeOff(writeOff(b.id, 3));
      assert.equal((await current(b.id)).quantity.toString(), '5'); assert.equal((await current(b.id)).reservedQuantity.toString(), '5');
      await assert.rejects(StockService.writeOff(writeOff(b.id, 1)), /вільний залишок/);
      const qp = await product(), qb = await batch(qp.id, 5);
      const qo = await outbound(qp.id, 5); const plan = await OutboundService.allocateOrder(qo.id, user.id);
      const a = plan.lines[0].allocations[0];
      await OutboundService.pickLine({ orderId: qo.id, lineId: a.lineId, batchId: a.batchId, locationId: a.locationId, pickedQty: 5, userId: user.id });
      await OutboundService.dispatchOrder(qo.id, user.id);
      const returnId = randomUUID();
      await OutboundService.returnStock({ orderId: qo.id, requestId: returnId, allocationId: a.id, targetLocationId: quarantine.id, quantity: 5, reason: 'Пошкоджена транспортна упаковка', userId: user.id });
      await assert.rejects(StockService.writeOff(writeOff(qb.id, 1, quarantine.id)), /контролі якості/);
      await QualityService.inspect({ returnId, requestId: randomUUID(), quantity: 5, decision: 'REJECT',
        checks: { identityMatched: true, packagingIntact: false, conditionAcceptable: false }, note: 'Товар пошкоджено', inspectorId: user.id });
      await assert.rejects(StockService.writeOff(writeOff(qb.id, 1, quarantine.id)), /контролі якості/);
      await StockService.adjust({ batchId: qb.id, locationId: quarantine.id, newQuantity: 7, userId: user.id, reason: 'Окремий вільний залишок цієї партії' });
      await StockService.writeOff(writeOff(qb.id, 2, quarantine.id));
      assert.equal((await current(qb.id, quarantine.id)).quantity.toString(), '5');
      assert.equal((await prisma.outboundReturn.findUniqueOrThrow({ where: { id: returnId } })).writtenOffQty.toString(), '0');
    });

    await t.test('repeated request IDs are idempotent and changed or unrelated operations are rejected', async () => {
      const p = await product(), b = await batch(p.id, 5), payload = writeOff(b.id, 2);
      await StockService.writeOff(payload); await StockService.writeOff(payload);
      for (const change of [{ quantity: 1 }, { reason: 'Інша причина' }, { userId: randomUUID() }, { locationId: picking.id }]) {
        await assert.rejects(StockService.writeOff({ ...payload, ...change }), /ID запиту/);
      }
      const unrelated = await prisma.stockMovement.create({ data: { type: 'INVENTORY_ADJUSTMENT', batchId: b.id, quantity: 1, userId: user.id } });
      await assert.rejects(StockService.writeOff({ ...payload, requestId: unrelated.id }), /ID запиту/);
      assert.equal((await current(b.id)).quantity.toString(), '3');
    });

    await t.test('blocked cells, missing stock and invalid quantities fail without deductions', async () => {
      const p = await product(), b = await batch(p.id, 2, blocked.id);
      await assert.rejects(StockService.writeOff(writeOff(b.id, 1, blocked.id)), /заблокована/);
      await assert.rejects(StockService.writeOff(writeOff(b.id, 1, picking.id)), (error: any) => error.statusCode === 404);
      for (const quantity of [0, -1, 0.0001, Infinity]) await assert.rejects(StockService.writeOff(writeOff(b.id, quantity, blocked.id)), /додатною/);
      await assert.rejects(StockService.writeOff({ ...writeOff(b.id, 1), reason: ' ' }), /причину/);
      assert.equal((await current(b.id, blocked.id)).quantity.toString(), '2');
    });

    await t.test('failed audit persistence rolls back a physical stock deduction', async () => {
      const p = await product(), b = await batch(p.id, 5);
      const payload = { ...writeOff(b.id, 2), userId: randomUUID() };
      await assert.rejects(StockService.writeOff(payload));
      assert.equal((await current(b.id)).quantity.toString(), '5');
      assert.equal(await prisma.stockMovement.count({ where: { id: payload.requestId } }), 0);
    });

    await t.test('concurrent disposal requests cannot double-spend the same free stock', async () => {
      const p = await product(), b = await batch(p.id, 5);
      const outcomes = await Promise.allSettled([StockService.writeOff(writeOff(b.id, 4)), StockService.writeOff(writeOff(b.id, 4))]);
      assert.equal(outcomes.filter((item) => item.status === 'fulfilled').length, 1);
      assert.equal((await current(b.id)).quantity.toString(), '1');
      const payload = writeOff(b.id, 0.1);
      await Promise.all([StockService.writeOff(payload), StockService.writeOff(payload)]);
      assert.equal((await current(b.id)).quantity.toString(), '0.9');
      assert.equal(await prisma.stockMovement.count({ where: { id: payload.requestId } }), 1);
    });

    await t.test('disposal racing FEFO reservation preserves stock or reservation atomically', async () => {
      const p = await product(), b = await batch(p.id, 5), order = await outbound(p.id, 4);
      const outcomes = await Promise.allSettled([StockService.writeOff(writeOff(b.id, 4)), OutboundService.allocateOrder(order.id, user.id)]);
      assert.equal(outcomes.filter((item) => item.status === 'fulfilled').length, 1);
      const row = await current(b.id);
      assert(['1:0', '5:4'].includes(row.quantity.toString() + ':' + row.reservedQuantity.toString()));
    });

    await t.test('replenishment excludes unusable stock and shows only unreceived open inbound quantities', async () => {
      const p = await product(10);
      await batch(p.id, 5); await batch(p.id, 1, picking.id);
      for (const loc of [receiving, quarantine, blocked, shipping]) await batch(p.id, 100, loc.id);
      await batch(p.id, 100, storage.id, -1); await batch(p.id, 100, storage.id, 30, 'QUARANTINE');
      await batch(p.id, 100, storage.id, 30, 'BLOCKED');
      const order = await outbound(p.id, 2); await OutboundService.allocateOrder(order.id, user.id);
      const partial = await inbound(p.id, 7);
      const expiryDate = new Date(Date.now() + 60 * 86400000).toISOString();
      await InboundService.receiveLine({ lineId: partial.lines[0].id, batchNumber: randomUUID(), expiryDate, receivedQty: 2, receivingLocationId: receiving.id, userId: user.id });
      await inbound(p.id, 3);
      const closed = await inbound(p.id, 1);
      await InboundService.receiveLine({ lineId: closed.lines[0].id, batchNumber: randomUUID(), expiryDate, receivedQty: 1, receivingLocationId: receiving.id, userId: user.id });
      const cancelled = await inbound(p.id, 99); await prisma.inboundOrder.update({ where: { id: cancelled.id }, data: { status: 'CANCELLED' } });
      const row = (await StockService.getReplenishment()).find((item) => item.id === p.id)!;
      assert.equal(row.availableQty.toString(), '4'); assert.equal(row.shortageQty.toString(), '6'); assert.equal(row.incomingQty.toString(), '8');
    });

    await t.test('replenishment includes absent products, uses exact decimals and respects the configured minimum', async () => {
      const absent = await product(10), fractional = await product(1), enough = await product(2), untracked = await product();
      await batch(fractional.id, 0.1); await batch(fractional.id, 0.2); await batch(enough.id, 2);
      const rows = await StockService.getReplenishment();
      assert.equal(rows.find((item) => item.id === absent.id)!.availableQty.toString(), '0');
      assert.equal(rows.find((item) => item.id === fractional.id)!.shortageQty.toString(), '0.7');
      assert.equal(rows.some((item) => item.id === enough.id || item.id === untracked.id), false);
      await prisma.product.update({ where: { id: enough.id }, data: { minStock: 3 } });
      assert.equal((await StockService.getReplenishment()).find((item) => item.id === enough.id)!.shortageQty.toString(), '1');
    });

    await t.test('cursor pagination returns more than 100 tied-date movements without duplicates or gaps', async () => {
      const p = await product(), b = await batch(p.id, 5), note = prefix + '-history';
      const createdAt = new Date(Date.now() - 86400000);
      await prisma.stockMovement.createMany({ data: Array.from({ length: 127 }, () => ({ id: randomUUID(), batchId: b.id, type: 'INVENTORY_ADJUSTMENT' as const, quantity: 1, userId: user.id, note, createdAt })) });
      const ids: string[] = []; let cursor: string | undefined;
      do {
        const page = await MovementService.getPage({ batchId: b.id, search: note, limit: 23, cursor });
        ids.push(...page.items.map((item) => item.id)); cursor = page.nextCursor || undefined;
        if (ids.length === 23) await prisma.stockMovement.create({ data: { batchId: b.id, type: 'INVENTORY_ADJUSTMENT', quantity: 1, userId: user.id, note } });
      } while (cursor);
      assert.equal(ids.length, 127); assert.equal(new Set(ids).size, 127);
      assert.equal((await MovementService.getAll({ batchId: b.id, limit: 5 })).length, 5);
    });

    await t.test('history filters search the entire journal and use inclusive start and exclusive end times', async () => {
      const p = await product(), b = await batch(p.id, 1);
      const from = '2026-11-01T22:00:00.000Z', to = '2026-11-02T22:00:00.000Z';
      for (const createdAt of ['2026-11-01T21:59:59.999Z', from, '2026-11-02T21:59:59.999Z', to]) {
        await prisma.stockMovement.create({ data: { batchId: b.id, type: 'WRITE_OFF', quantity: 0.1, sourceLocId: storage.id, userId: user.id,
          referenceDoc: prefix + '-DOCUMENT', note: 'Пошкоджено зовнішню упаковку', createdAt: new Date(createdAt) } });
      }
      for (const search of [p.sku, p.barcode!, b.batchNumber, prefix + '-DOCUMENT', 'пошкоджено', storage.code, user.fullName]) {
        const page = await MovementService.getPage({ batchId: b.id, search, type: 'WRITE_OFF', from, to });
        assert.equal(page.items.length, 2, search);
        assert(!JSON.stringify(page).includes('passwordHash'));
      }
      assert.equal((await MovementService.getPage({ batchId: b.id, type: 'INTERNAL_TRANSFER', from, to })).items.length, 0);
      assert.equal((await MovementService.getPage({ search: randomUUID() })).items.length, 0);
    });

    await t.test('write-off and history schemas reject malformed quantities, cursors and filters', () => {
      const valid = writeOff(randomUUID(), 0.001);
      assert(StockWriteOffSchema.safeParse(valid).success);
      for (const change of [{ quantity: 0 }, { quantity: 0.0001 }, { reason: ' ' }, { requestId: 'bad' }]) assert(!StockWriteOffSchema.safeParse({ ...valid, ...change }).success);
      for (const query of [{ limit: 0 }, { limit: 101 }, { limit: '12junk' }, { cursor: 'bad' }, { type: 'UNKNOWN' }, { from: '2026-12-01' }, { from: '2026-12-02T00:00:00Z', to: '2026-12-01T00:00:00Z' }]) assert(!MovementQuerySchema.safeParse(query).success);
      assert(MovementQuerySchema.safeParse({ from: '2026-12-01T00:00:00Z', to: '2026-12-01T00:00:00.001Z', limit: '25' }).success);
    });
  } finally {
    await prisma.stockMovement.deleteMany({ where: { userId: user.id } });
    await prisma.outboundOrder.deleteMany({ where: { id: { in: outboundIds } } });
    await prisma.inboundOrder.deleteMany({ where: { id: { in: inboundIds } } });
    await prisma.stockItem.deleteMany({ where: { batch: { productId: { in: productIds } } } });
    await prisma.batch.deleteMany({ where: { productId: { in: productIds } } });
    await prisma.product.deleteMany({ where: { id: { in: productIds } } });
    await prisma.location.deleteMany({ where: { id: { in: locationIds } } });
    await prisma.user.delete({ where: { id: user.id } });
    await prisma.$disconnect();
  }
});
