import { prisma } from '../config/index.js';
import { MovementType, OrderStatus, ZoneType, BatchStatus } from '@prisma/client';
import { Decimal } from '@prisma/client/runtime/library';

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
    if (!order) throw new Error('Документ надходження не знайдено');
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

    return prisma.$transaction(async (tx) => {
      // 1. Отримуємо рядок накладної
      const line = await tx.inboundLine.findUnique({
        where: { id: data.lineId },
        include: { order: true, product: true },
      });

      if (!line) throw new Error('Рядок документа надходження не знайдено');
      if (line.order.status === OrderStatus.COMPLETED) {
        throw new Error('Документ уже виконано');
      }

      // 2. Визначаємо комірку зони приймання (RECEIVING)
      let locationId = data.receivingLocationId;
      if (!locationId) {
        let receivingLoc = await tx.location.findFirst({
          where: { zone: ZoneType.RECEIVING, isBlocked: false },
        });

        if (!receivingLoc) {
          // Якщо зони ще нема, створимо дефолтну комірку приймання
          receivingLoc = await tx.location.create({
            data: {
              code: 'RCV-01',
              barcode: 'LOC-RCV-01',
              zone: ZoneType.RECEIVING,
            },
          });
        }
        locationId = receivingLoc.id;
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
            expiryDate: new Date(data.expiryDate),
            manufactureDate: data.manufactureDate ? new Date(data.manufactureDate) : null,
            status: BatchStatus.ACTIVE,
          },
        });
      }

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

      const isAllReceived = allLines.every((l) =>
        (l.id === line.id ? l.receivedQty.plus(qtyDecimal) : l.receivedQty).greaterThanOrEqualTo(
          l.expectedQty
        )
      );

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
