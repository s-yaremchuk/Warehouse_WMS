import { prisma } from '../config/index.js';
import { MovementType, BatchStatus } from '@prisma/client';
import { Decimal } from '@prisma/client/runtime/library';

export class StockService {
  static async getCurrentStock(productId?: string, locationId?: string) {
    return prisma.stockItem.findMany({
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

    return prisma.$transaction(async (tx) => {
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
        throw new Error('Партія відсутня у зазначеній вихідній комірці');
      }

      if (sourceStock.location.isBlocked) {
        throw new Error('Вихідна комірка заблокована для операцій');
      }

      const availableQty = sourceStock.quantity.minus(sourceStock.reservedQuantity);
      if (availableQty.lessThan(qtyDecimal)) {
        throw new Error(
          `Недостатньо доступного залишку. Доступно: ${availableQty.toString()}, запитано: ${data.quantity}`
        );
      }

      // 2. Перевіряємо цільову комірку
      const targetLoc = await tx.location.findUnique({
        where: { id: data.targetLocationId },
      });

      if (!targetLoc) {
        throw new Error('Цільову комірку не знайдено');
      }

      if (targetLoc.isBlocked) {
        throw new Error('Цільова комірка заблокована');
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
          type: MovementType.INTERNAL_TRANSFER,
          batchId: data.batchId,
          sourceLocId: data.sourceLocationId,
          targetLocId: data.targetLocationId,
          quantity: qtyDecimal,
          userId: data.userId,
          note: data.note || 'Внутрішнє переміщення комірником',
        },
        include: {
          batch: { include: { product: true } },
          sourceLoc: true,
          targetLoc: true,
          user: true,
        },
      });

      return movement;
    });
  }

  // FEFO Allocation: Автоматичний підбір та резервування партій за терміном придатності
  static async allocateFefo(productId: string, requestedQty: number) {
    let needed = new Decimal(requestedQty);

    return prisma.$transaction(async (tx) => {
      // Знаходимо всі активні запаси даного товару з найближчим терміном придатності
      const availableStocks = await tx.stockItem.findMany({
        where: {
          batch: {
            productId,
            status: BatchStatus.ACTIVE,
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
        allocatedQty: number;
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
            allocatedQty: allocateFromThis.toNumber(),
          });

          needed = needed.minus(allocateFromThis);
        }
      }

      if (needed.greaterThan(0)) {
        throw new Error(
          `Недостатньо вільного товару на складі за правилом FEFO. Не вистачає ще: ${needed.toString()} од.`
        );
      }

      return allocations;
    });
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

    return prisma.$transaction(async (tx) => {
      const currentStock = await tx.stockItem.findUnique({
        where: {
          batchId_locationId: {
            batchId: data.batchId,
            locationId: data.locationId,
          },
        },
      });

      const oldQty = currentStock ? currentStock.quantity : new Decimal(0);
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
