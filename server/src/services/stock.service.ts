import { prisma } from '../config/index.js';
import { MovementType, BatchStatus, Prisma } from '@prisma/client';
import { Decimal } from '@prisma/client/runtime/library';
import { AppError } from '../utils/app-error.js';
import { inventoryTransaction } from '../utils/transaction.js';
import { qualityHeldQuantity } from '../utils/quality-hold.js';

export class StockService {
  static async getReplenishment() {
    // The same eligibility conditions as FEFO; incoming goods remain a separate column.
    return prisma.$transaction(async (tx) => {
      const now = new Date();
      const products = await tx.product.findMany({
        where: { minStock: { gt: 0 } }, orderBy: { sku: 'asc' },
        select: { id: true, sku: true, name: true, unit: true, minStock: true,
          batches: { where: { status: 'ACTIVE', expiryDate: { gt: now } }, select: {
            stockItems: { where: { location: { isBlocked: false, zone: { in: ['STORAGE', 'PICKING'] } } },
              select: { quantity: true, reservedQuantity: true } },
          } },
        },
      });
      const incoming = await tx.inboundLine.findMany({
        where: { order: { status: { in: ['DRAFT', 'IN_PROGRESS'] } } },
        select: { productId: true, expectedQty: true, receivedQty: true },
      });
      const pending = new Map<string, Decimal>();
      for (const line of incoming) {
        pending.set(line.productId, (pending.get(line.productId) || new Decimal(0))
          .plus(Decimal.max(0, line.expectedQty.minus(line.receivedQty))));
      }
      return products.flatMap(({ batches, ...product }) => {
        const availableQty = batches.flatMap((batch) => batch.stockItems).reduce((sum, stock) =>
          sum.plus(Decimal.max(0, stock.quantity.minus(stock.reservedQuantity))), new Decimal(0));
        const shortageQty = Decimal.max(0, new Decimal(product.minStock).minus(availableQty));
        if (shortageQty.isZero()) return [];
        return [{ ...product, availableQty, shortageQty, incomingQty: pending.get(product.id) || new Decimal(0) }];
      });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  }

  static async writeOff(data: {
    requestId: string; batchId: string; locationId: string; quantity: number; reason: string; userId: string;
  }) {
    const quantity = new Decimal(data.quantity);
    const reason = data.reason.trim();
    if (!quantity.isFinite() || !quantity.greaterThan(0) || quantity.decimalPlaces() > 3) {
      throw new AppError('Кількість списання має бути додатною, до трьох десяткових знаків', 400);
    }
    if (reason.length < 3 || reason.length > 1000) throw new AppError('Вкажіть причину списання від 3 до 1000 символів', 400);
    const referenceDoc = 'WO-' + data.requestId;
    return inventoryTransaction(async (tx) => {
      const previous = await tx.stockMovement.findUnique({ where: { id: data.requestId } });
      if (previous) {
        if (previous.type !== MovementType.WRITE_OFF || previous.referenceDoc !== referenceDoc ||
            previous.batchId !== data.batchId || previous.sourceLocId !== data.locationId ||
            previous.targetLocId !== null || !previous.quantity.equals(quantity) || previous.note !== reason || previous.userId !== data.userId) {
          throw new AppError('Цей ID запиту вже використано для іншої операції');
        }
        return previous;
      }
      const stock = await tx.stockItem.findUnique({
        where: { batchId_locationId: { batchId: data.batchId, locationId: data.locationId } },
        include: { location: true },
      });
      if (!stock) throw new AppError('Залишок у цій комірці не знайдено', 404);
      if (stock.location.isBlocked) throw new AppError('Комірка заблокована для операцій');
      const held = await qualityHeldQuantity(tx, data.batchId, data.locationId);
      const free = stock.quantity.minus(stock.reservedQuantity).minus(held);
      if (quantity.greaterThan(free)) {
        throw new AppError('Кількість перевищує вільний залишок. Резерви й повернення на контролі якості не можна списувати цією дією');
      }
      const remaining = stock.quantity.minus(quantity);
      if (remaining.isZero()) await tx.stockItem.delete({ where: { id: stock.id } });
      else await tx.stockItem.update({ where: { id: stock.id }, data: { quantity: remaining } });
      return tx.stockMovement.create({ data: {
        id: data.requestId, type: MovementType.WRITE_OFF, batchId: data.batchId,
        sourceLocId: data.locationId, quantity, note: reason, userId: data.userId, referenceDoc,
      } });
    });
  }

  static async getCurrentStock(productId?: string, locationId?: string) {
    const stocks = await prisma.stockItem.findMany({
      where: {
        AND: [
          productId ? { batch: { productId } } : {},
          locationId ? { locationId } : {},
        ],
      },
      include: {
        location: true,
        batch: {
          include: {
            product: {
              include: {
                category: true,
              },
            },
            supplier: true,
          },
        },
      },
      orderBy: [
        { batch: { expiryDate: 'asc' } },
        { location: { code: 'asc' } },
      ],
    });
    const returns = await prisma.outboundReturn.findMany({
      where: { qualityRequired: true, allocation: { batchId: { in: [...new Set(stocks.map((stock) => stock.batchId))] } } },
      select: { locationId: true, quantity: true, approvedQty: true, writtenOffQty: true, allocation: { select: { batchId: true } } },
    });
    const held = new Map<string, Decimal>();
    for (const returned of returns) {
      const key = returned.allocation.batchId + ':' + returned.locationId;
      held.set(key, (held.get(key) || new Decimal(0)).plus(returned.quantity).minus(returned.approvedQty).minus(returned.writtenOffQty));
    }
    return stocks.map((stock) => ({ ...stock, qualityHeldQuantity: held.get(stock.batchId + ':' + stock.locationId) || new Decimal(0) }));
  }

  static async transfer(data: {
    batchId: string;
    sourceLocationId: string;
    targetLocationId: string;
    quantity: number;
    userId: string;
    note?: string;
  }) {
    const qtyDecimal = new Decimal(data.quantity);
    if (!qtyDecimal.isFinite() || !qtyDecimal.greaterThan(0)) throw new AppError('Кількість має бути додатною', 400);
    if (data.sourceLocationId === data.targetLocationId) throw new AppError('Оберіть іншу цільову комірку', 400);

    return inventoryTransaction(async (tx) => {
      // 1. Перевіряємо вихідну комірку та наявність партії
      const sourceStock = await tx.stockItem.findUnique({
        where: {
          batchId_locationId: {
            batchId: data.batchId,
            locationId: data.sourceLocationId,
          },
        },
        include: { location: true },
      });

      if (!sourceStock) {
        throw new AppError('Партія відсутня у зазначеній вихідній комірці', 404);
      }

      if (sourceStock.location.isBlocked) {
        throw new AppError('Вихідна комірка заблокована для операцій');
      }

      const qualityHold = await qualityHeldQuantity(tx, data.batchId, data.sourceLocationId);
      const availableQty = sourceStock.quantity.minus(sourceStock.reservedQuantity).minus(qualityHold);
      if (qualityHold.greaterThan(0) && availableQty.lessThan(qtyDecimal)) {
        throw new AppError('Повернення очікують контролю якості або відхилені. Випуск із карантину доступний через перевірку якості');
      }
      if (availableQty.lessThan(qtyDecimal)) {
        throw new AppError(
          `Недостатньо доступного залишку. Доступно: ${availableQty.toString()}, запитано: ${data.quantity}`
        );
      }

      // 2. Перевіряємо цільову комірку
      const targetLoc = await tx.location.findUnique({
        where: { id: data.targetLocationId },
      });

      if (!targetLoc) {
        throw new AppError('Цільову комірку не знайдено', 404);
      }

      if (targetLoc.isBlocked) {
        throw new AppError('Цільова комірка заблокована');
      }

      // 3. Зменшуємо залишок у вихідній комірці
      const newSourceQty = sourceStock.quantity.minus(qtyDecimal);
      if (newSourceQty.isZero() && sourceStock.reservedQuantity.isZero()) {
        await tx.stockItem.delete({
          where: { id: sourceStock.id },
        });
      } else {
        await tx.stockItem.update({
          where: { id: sourceStock.id },
          data: { quantity: newSourceQty },
        });
      }

      // 4. Збільшуємо або створюємо залишок у цільовій комірці
      await tx.stockItem.upsert({
        where: {
          batchId_locationId: {
            batchId: data.batchId,
            locationId: data.targetLocationId,
          },
        },
        update: {
          quantity: { increment: qtyDecimal },
        },
        create: {
          batchId: data.batchId,
          locationId: data.targetLocationId,
          quantity: qtyDecimal,
          reservedQuantity: new Decimal(0),
        },
      });

      // 5. Записуємо рух в аудит-лог
      const movement = await tx.stockMovement.create({
        data: {
          type: sourceStock.location.zone === 'RECEIVING' && ['STORAGE', 'PICKING'].includes(targetLoc.zone)
            ? MovementType.PUTAWAY : MovementType.INTERNAL_TRANSFER,
          batchId: data.batchId,
          sourceLocId: data.sourceLocationId,
          targetLocId: data.targetLocationId,
          quantity: qtyDecimal,
          userId: data.userId,
          note: data.note || (sourceStock.location.zone === 'RECEIVING' && ['STORAGE', 'PICKING'].includes(targetLoc.zone)
            ? 'Розміщення товару після приймання' : 'Внутрішнє переміщення комірником'),
        },
        include: {
          batch: { include: { product: true } },
          sourceLoc: true,
          targetLoc: true,
          user: { select: { id: true, fullName: true, email: true, role: true } },
        },
      });

      return movement;
    });
  }

  // FEFO Allocation: Автоматичний підбір та резервування партій за терміном придатності
  static async allocateFefo(productId: string, requestedQty: Prisma.Decimal, tx: Prisma.TransactionClient) {
    let needed = new Decimal(requestedQty);

    // Знаходимо всі активні запаси даного товару з найближчим терміном придатності
    const availableStocks = await tx.stockItem.findMany({
      where: {
        batch: {
          productId,
          status: BatchStatus.ACTIVE,
          expiryDate: { gt: new Date() },
        },
        location: {
          isBlocked: false,
          zone: { in: ['STORAGE', 'PICKING'] },
        },
      },
      include: {
        batch: true,
        location: true,
      },
      orderBy: [
        { batch: { expiryDate: 'asc' } },
        { location: { code: 'asc' } },
      ],
    });

    const allocations: Array<{
      batchId: string;
      batchNumber: string;
      expiryDate: Date;
      locationId: string;
      locationCode: string;
      allocatedQty: Prisma.Decimal;
    }> = [];

    for (const stock of availableStocks) {
      if (needed.isZero()) break;

      const freeQty = stock.quantity.minus(stock.reservedQuantity);
      if (freeQty.greaterThan(0)) {
        const allocateFromThis = Decimal.min(freeQty, needed);

        // Резервуємо
        await tx.stockItem.update({
          where: { id: stock.id },
          data: {
            reservedQuantity: { increment: allocateFromThis },
          },
        });

        allocations.push({
          batchId: stock.batchId,
          batchNumber: stock.batch.batchNumber,
          expiryDate: stock.batch.expiryDate,
          locationId: stock.locationId,
          locationCode: stock.location.code,
          allocatedQty: allocateFromThis,
        });

        needed = needed.minus(allocateFromThis);
      }
    }

    if (needed.greaterThan(0)) {
      throw new AppError(
        `Недостатньо вільного товару на складі за правилом FEFO. Не вистачає ще: ${needed.toString()} од.`
      );
    }

    return allocations;
  }

  // Інвентаризаційне коригування залишку
  static async adjust(data: {
    batchId: string;
    locationId: string;
    newQuantity: number;
    userId: string;
    reason: string;
  }) {
    const newQty = new Decimal(data.newQuantity);
    if (!newQty.isFinite() || newQty.isNegative()) throw new AppError('Залишок не може бути від’ємним', 400);

    return inventoryTransaction(async (tx) => {
      const currentStock = await tx.stockItem.findUnique({
        where: {
          batchId_locationId: {
            batchId: data.batchId,
            locationId: data.locationId,
          },
        },
      });

      const oldQty = currentStock ? currentStock.quantity : new Decimal(0);
      if (currentStock && newQty.lessThan(currentStock.reservedQuantity)) {
        throw new AppError('Фактичний залишок не може бути меншим за зарезервований');
      }
      const qualityHold = await qualityHeldQuantity(tx, data.batchId, data.locationId);
      if (newQty.lessThan(qualityHold.plus(currentStock?.reservedQuantity || 0))) {
        throw new AppError('Залишок не може бути меншим за резерв і товар, утриманий для контролю якості');
      }
      const diff = newQty.minus(oldQty);

      if (diff.isZero()) {
        return { message: 'Кількість не змінилась' };
      }

      if (newQty.isZero()) {
        if (currentStock) {
          await tx.stockItem.delete({ where: { id: currentStock.id } });
        }
      } else {
        await tx.stockItem.upsert({
          where: {
            batchId_locationId: {
              batchId: data.batchId,
              locationId: data.locationId,
            },
          },
          update: { quantity: newQty },
          create: {
            batchId: data.batchId,
            locationId: data.locationId,
            quantity: newQty,
          },
        });
      }

      await tx.stockMovement.create({
        data: {
          type: MovementType.INVENTORY_ADJUSTMENT,
          batchId: data.batchId,
          sourceLocId: diff.isNegative() ? data.locationId : null,
          targetLocId: diff.isPositive() ? data.locationId : null,
          quantity: diff.abs(),
          userId: data.userId,
          note: `Інвентаризація: ${data.reason}. Було: ${oldQty.toString()}, Стало: ${newQty.toString()}`,
        },
      });

      return {
        previousQuantity: oldQty.toNumber(),
        newQuantity: newQty.toNumber(),
        difference: diff.toNumber(),
      };
    });
  }
}
