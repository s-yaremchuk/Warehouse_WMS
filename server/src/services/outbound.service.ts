import { prisma } from '../config/index.js';
import { MovementType, OrderStatus } from '@prisma/client';
import { Decimal } from '@prisma/client/runtime/library';
import { StockService } from './stock.service.js';

export class OutboundService {
  static async getAllOrders() {
    return prisma.outboundOrder.findMany({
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
    const order = await prisma.outboundOrder.findUnique({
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
    if (!order) throw new Error('Замовлення на відвантаження не знайдено');
    return order;
  }

  static async createOrder(data: {
    documentNumber: string;
    note?: string;
    lines: Array<{ productId: string; requestedQty: number }>;
  }) {
    return prisma.outboundOrder.create({
      data: {
        documentNumber: data.documentNumber,
        note: data.note,
        lines: {
          create: data.lines.map((l) => ({
            productId: l.productId,
            requestedQty: new Decimal(l.requestedQty),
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

  // Автоматична алокація за FEFO
  static async allocateOrder(orderId: string) {
    const order = await this.getOrderById(orderId);
    if (order.status !== OrderStatus.DRAFT) {
      throw new Error('Алокація можлива лише для замовлень у статусі DRAFT');
    }

    const allocationResults: any[] = [];

    for (const line of order.lines) {
      const remainingNeeded = line.requestedQty.minus(line.pickedQty);
      if (remainingNeeded.greaterThan(0)) {
        const allocs = await StockService.allocateFefo(
          line.productId,
          remainingNeeded.toNumber()
        );
        allocationResults.push({
          lineId: line.id,
          product: line.product.name,
          allocations: allocs,
        });
      }
    }

    await prisma.outboundOrder.update({
      where: { id: orderId },
      data: { status: OrderStatus.IN_PROGRESS },
    });

    return allocationResults;
  }

  // Підтвердження відбору позиції комірником
  static async pickLine(data: {
    orderId: string;
    lineId: string;
    batchId: string;
    locationId: string;
    pickedQty: number;
    userId: string;
  }) {
    const qtyDecimal = new Decimal(data.pickedQty);

    return prisma.$transaction(async (tx) => {
      const line = await tx.outboundLine.findUnique({
        where: { id: data.lineId },
        include: { order: true, product: true },
      });

      if (!line) throw new Error('Позицію замовлення не знайдено');

      const stock = await tx.stockItem.findUnique({
        where: {
          batchId_locationId: {
            batchId: data.batchId,
            locationId: data.locationId,
          },
        },
      });

      if (!stock || stock.quantity.lessThan(qtyDecimal)) {
        throw new Error('Недостатньо фізичного товару в зазначеній комірці для підтвердження відбору');
      }

      // Зменшуємо фізичну кількість і резерв
      const newQty = stock.quantity.minus(qtyDecimal);
      const newReserved = Decimal.max(0, stock.reservedQuantity.minus(qtyDecimal));

      if (newQty.isZero() && newReserved.isZero()) {
        await tx.stockItem.delete({ where: { id: stock.id } });
      } else {
        await tx.stockItem.update({
          where: { id: stock.id },
          data: {
            quantity: newQty,
            reservedQuantity: newReserved,
          },
        });
      }

      // Оновлюємо рядок замовлення
      await tx.outboundLine.update({
        where: { id: line.id },
        data: {
          batchId: data.batchId,
          pickedQty: { increment: qtyDecimal },
        },
      });

      // Фіксуємо рух відбору
      await tx.stockMovement.create({
        data: {
          type: MovementType.PICKING_CONFIRM,
          batchId: data.batchId,
          sourceLocId: data.locationId,
          quantity: qtyDecimal,
          userId: data.userId,
          referenceDoc: line.order.documentNumber,
          note: `Відбір позиції ${line.product.name} для замовлення ${line.order.documentNumber}`,
        },
      });

      return { success: true };
    });
  }

  // Фінальне відвантаження замовлення
  static async dispatchOrder(orderId: string, userId: string) {
    const order = await this.getOrderById(orderId);
    if (order.status === OrderStatus.COMPLETED) {
      throw new Error('Замовлення вже відвантажено');
    }

    return prisma.$transaction(async (tx) => {
      await tx.outboundOrder.update({
        where: { id: orderId },
        data: {
          status: OrderStatus.COMPLETED,
          completedAt: new Date(),
        },
      });

      for (const line of order.lines) {
        if (line.batchId && line.pickedQty.greaterThan(0)) {
          await tx.stockMovement.create({
            data: {
              type: MovementType.OUTBOUND_DISPATCH,
              batchId: line.batchId,
              quantity: line.pickedQty,
              userId,
              referenceDoc: order.documentNumber,
              note: `Відвантаження зі складу замовлення ${order.documentNumber}`,
            },
          });
        }
      }

      return { success: true, message: 'Замовлення успішно відвантажено зі складу' };
    });
  }
}
