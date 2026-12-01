import { prisma } from '../config/index.js';
import { MovementType, OrderStatus, ZoneType, BatchStatus } from '@prisma/client';
import { Decimal } from '@prisma/client/runtime/library';
import { AppError } from '../utils/app-error.js';
import { inventoryTransaction } from '../utils/transaction.js';

export class InboundService {
  static async getAllOrders() {
    return prisma.inboundOrder.findMany({
      include: {
        lines: {
          include: {
            product: true,
            batch: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  static async getOrderById(id: string) {
    const order = await prisma.inboundOrder.findUnique({
      where: { id },
      include: {
        lines: {
          include: {
            product: true,
            batch: true,
          },
        },
      },
    });
    if (!order) throw new AppError('Документ надходження не знайдено', 404);
    return order;
  }

  static async createOrder(data: {
    documentNumber: string;
    note?: string;
    lines: Array<{ productId: string; expectedQty: number }>;
  }) {
    return prisma.inboundOrder.create({
      data: {
        documentNumber: data.documentNumber,
        note: data.note,
        lines: {
          create: data.lines.map((l) => ({
            productId: l.productId,
            expectedQty: new Decimal(l.expectedQty),
          })),
        },
      },
      include: {
        lines: {
          include: { product: true },
        },
      },
    });
  }

  static async receiveLine(data: {
    lineId: string;
    batchNumber: string;
    expiryDate: string;
    manufactureDate?: string;
    receivedQty: number;
    receivingLocationId?: string;
    userId: string;
  }) {
    const qtyDecimal = new Decimal(data.receivedQty);
    if (!qtyDecimal.isFinite() || !qtyDecimal.greaterThan(0) || qtyDecimal.decimalPlaces() > 3) {
      throw new AppError('Кількість має бути додатною, до трьох десяткових знаків', 400);
    }
    const expiryDate = new Date(data.expiryDate);
    const manufactureDate = data.manufactureDate ? new Date(data.manufactureDate) : null;
    if (!Number.isFinite(expiryDate.getTime()) || expiryDate <= new Date()) throw new AppError('Термін придатності має бути в майбутньому');
    if (manufactureDate && (!Number.isFinite(manufactureDate.getTime()) || manufactureDate > new Date() || manufactureDate >= expiryDate)) {
      throw new AppError('Некоректна дата виробництва');
    }

    return inventoryTransaction(async (tx) => {
      // 1. Отримуємо рядок накладної
      const line = await tx.inboundLine.findUnique({
        where: { id: data.lineId },
        include: { order: true, product: true, batch: true },
      });

      if (!line) throw new AppError('Рядок документа надходження не знайдено', 404);
      if (line.order.status === OrderStatus.COMPLETED || line.order.status === OrderStatus.CANCELLED) {
        throw new AppError('Документ уже закрито');
      }
      if (line.receivedQty.plus(qtyDecimal).greaterThan(line.expectedQty)) {
        throw new AppError('Кількість перевищує залишок до приймання');
      }
      // A line represents one lot. Never silently replace the lot of earlier receipts.
      if (line.batch && line.batch.batchNumber !== data.batchNumber) {
        throw new AppError('Позиція вже приймалася з іншою партією. Для нової партії створіть окрему позицію надходження');
      }

      // 2. Визначаємо комірку зони приймання (RECEIVING)
      let locationId = data.receivingLocationId;
      if (!locationId) {
        const receivingLoc = await tx.location.findFirst({
          where: { zone: ZoneType.RECEIVING, isBlocked: false },
          orderBy: { code: 'asc' },
        });

        if (!receivingLoc) {
          throw new AppError('Створіть і розблокуйте комірку в зоні приймання');
        }
        locationId = receivingLoc.id;
      }
      const receivingLocation = await tx.location.findUnique({ where: { id: locationId } });
      if (!receivingLocation || receivingLocation.isBlocked || receivingLocation.zone !== ZoneType.RECEIVING) {
        throw new AppError('Приймання можливе лише у відкриту комірку зони приймання');
      }

      // 3. Знаходимо або створюємо партію
      let batch = await tx.batch.findUnique({
        where: {
          productId_batchNumber: {
            productId: line.productId,
            batchNumber: data.batchNumber,
          },
        },
      });

      if (!batch) {
        batch = await tx.batch.create({
          data: {
            productId: line.productId,
            batchNumber: data.batchNumber,
            expiryDate,
            manufactureDate,
            status: BatchStatus.ACTIVE,
          },
        });
      } else if (batch.expiryDate.toISOString().slice(0, 10) !== expiryDate.toISOString().slice(0, 10)) {
        throw new AppError('Для цієї партії вже вказано інший термін придатності');
      }
      if (batch.status !== BatchStatus.ACTIVE) throw new AppError('Приймання заблокованої або карантинної партії недоступне');

      // 4. Оновлюємо рядок документа
      await tx.inboundLine.update({
        where: { id: line.id },
        data: {
          batchId: batch.id,
          receivedQty: { increment: qtyDecimal },
        },
      });

      // 5. Оприбутковуємо в StockItem
      await tx.stockItem.upsert({
        where: {
          batchId_locationId: {
            batchId: batch.id,
            locationId: locationId,
          },
        },
        update: {
          quantity: { increment: qtyDecimal },
        },
        create: {
          batchId: batch.id,
          locationId: locationId,
          quantity: qtyDecimal,
          reservedQuantity: new Decimal(0),
        },
      });

      // 6. Фіксуємо рух у журналі
      await tx.stockMovement.create({
        data: {
          type: MovementType.INBOUND_RECEIVE,
          batchId: batch.id,
          targetLocId: locationId,
          quantity: qtyDecimal,
          userId: data.userId,
          referenceDoc: line.order.documentNumber,
          note: `Приймання товару ${line.product.name} (партія ${batch.batchNumber})`,
        },
      });

      // 7. Перевіряємо, чи всі рядки закриті
      const allLines = await tx.inboundLine.findMany({
        where: { orderId: line.orderId },
      });

      // These rows already contain the increment made above.
      const isAllReceived = allLines.every((l) => l.receivedQty.greaterThanOrEqualTo(l.expectedQty));

      if (isAllReceived) {
        await tx.inboundOrder.update({
          where: { id: line.orderId },
          data: {
            status: OrderStatus.COMPLETED,
            completedAt: new Date(),
          },
        });
      } else {
        await tx.inboundOrder.update({
          where: { id: line.orderId },
          data: { status: OrderStatus.IN_PROGRESS },
        });
      }

      return {
        success: true,
        batch,
        receivedLocationId: locationId,
        receivedQty: data.receivedQty,
      };
    });
  }
}
