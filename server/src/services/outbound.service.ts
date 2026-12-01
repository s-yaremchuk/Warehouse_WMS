import { prisma } from '../config/index.js';
import { MovementType, OrderStatus, Prisma } from '@prisma/client';
import { Decimal } from '@prisma/client/runtime/library';
import { StockService } from './stock.service.js';
import { AppError } from '../utils/app-error.js';
import { inventoryTransaction } from '../utils/transaction.js';

const orderInclude = {
  cancelledBy: { select: { id: true, fullName: true, email: true, role: true } },
  lines: { orderBy: [{ product: { sku: 'asc' } }, { id: 'asc' }], include: {
    product: true, batch: true,
    allocations: {
      orderBy: [{ batch: { expiryDate: 'asc' } }, { location: { code: 'asc' } }],
      include: {
        batch: true,
        location: true,
        returns: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], include: {
          location: true, user: { select: { id: true, fullName: true, email: true, role: true } },
          qualityInspections: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], include: {
            inspector: { select: { id: true, fullName: true, email: true, role: true } }, targetLocation: true,
          } },
          writeOffs: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], include: { user: {
            select: { id: true, fullName: true, email: true, role: true },
          } } },
        } },
      },
    },
  } },
} satisfies Prisma.OutboundOrderInclude;

export class OutboundService {
  static async getAllOrders() {
    return prisma.outboundOrder.findMany({ include: orderInclude, orderBy: { createdAt: 'desc' } });
  }

  static async getOrderById(id: string) {
    const order = await prisma.outboundOrder.findUnique({ where: { id }, include: orderInclude });
    if (!order) throw new AppError('Замовлення на відвантаження не знайдено', 404);
    return order;
  }

  static async createOrder(data: {
    documentNumber: string;
    note?: string;
    lines: Array<{ productId: string; requestedQty: number }>;
  }) {
    return prisma.outboundOrder.create({
      data: {
        documentNumber: data.documentNumber, note: data.note,
        lines: { create: data.lines.map((line) => ({
          productId: line.productId, requestedQty: new Decimal(line.requestedQty),
        })) },
      },
      include: orderInclude,
    });
  }

  static async allocateOrder(orderId: string, userId: string) {
    return inventoryTransaction(async (tx) => {
      const order = await tx.outboundOrder.findUnique({ where: { id: orderId }, include: orderInclude });
      if (!order) throw new AppError('Замовлення не знайдено', 404);
      // A repeated request must not create a second reservation.
      if (order.status === OrderStatus.IN_PROGRESS && order.lines.every((line) => line.allocations.length > 0)) {
        return order;
      }
      if (order.status !== OrderStatus.DRAFT) {
        throw new AppError('Резервування можливе лише для чернетки замовлення');
      }
      for (const line of order.lines) {
        const allocations = await StockService.allocateFefo(line.productId, line.requestedQty, tx);
        for (const allocation of allocations) {
          await tx.outboundAllocation.create({
            data: {
              lineId: line.id, batchId: allocation.batchId,
              locationId: allocation.locationId, allocatedQty: allocation.allocatedQty,
            },
          });
          await tx.stockMovement.create({
            data: {
              type: MovementType.PICKING_RESERVATION, batchId: allocation.batchId,
              sourceLocId: allocation.locationId, quantity: allocation.allocatedQty,
              userId, referenceDoc: order.documentNumber,
              note: 'Резервування за FEFO; фізичний залишок не змінено',
            },
          });
        }
      }
      return tx.outboundOrder.update({
        where: { id: orderId }, data: { status: OrderStatus.IN_PROGRESS }, include: orderInclude,
      });
    });
  }

  static async pickLine(data: {
    orderId: string; lineId: string; batchId: string;
    locationId: string; pickedQty: number; userId: string;
  }) {
    const qty = new Decimal(data.pickedQty);
    if (!qty.isFinite() || !qty.greaterThan(0)) throw new AppError('Кількість має бути додатною', 400);
    return inventoryTransaction(async (tx) => {
      const line = await tx.outboundLine.findUnique({
        where: { id: data.lineId }, include: { order: true, product: true },
      });
      if (!line || line.orderId !== data.orderId) throw new AppError('Позиція не належить цьому замовленню', 404);
      if (line.order.status !== OrderStatus.IN_PROGRESS) throw new AppError('Спочатку зарезервуйте товар за FEFO');
      if (line.pickedQty.plus(qty).greaterThan(line.requestedQty)) throw new AppError('Кількість перевищує залишок до відбору');
      const allocation = await tx.outboundAllocation.findUnique({
        where: { lineId_batchId_locationId: {
          lineId: line.id, batchId: data.batchId, locationId: data.locationId,
        } },
        include: { batch: true, location: true },
      });
      if (!allocation || allocation.allocatedQty.minus(allocation.pickedQty).lessThan(qty)) {
        throw new AppError('У цій комірці немає достатнього резерву саме для цієї позиції');
      }
      if (allocation.batch.productId !== line.productId || allocation.batch.status !== 'ACTIVE' ||
          allocation.batch.expiryDate <= new Date() || allocation.location.isBlocked) {
        throw new AppError('Партія прострочена, недоступна або комірка заблокована');
      }
      const stock = await tx.stockItem.findUnique({
        where: { batchId_locationId: { batchId: data.batchId, locationId: data.locationId } },
      });
      if (!stock || stock.quantity.lessThan(qty) || stock.reservedQuantity.lessThan(qty)) {
        throw new AppError('Недостатньо зарезервованого товару в комірці');
      }
      const quantity = stock.quantity.minus(qty);
      const reservedQuantity = stock.reservedQuantity.minus(qty);
      if (quantity.isZero() && reservedQuantity.isZero()) {
        await tx.stockItem.delete({ where: { id: stock.id } });
      } else {
        await tx.stockItem.update({ where: { id: stock.id }, data: { quantity, reservedQuantity } });
      }
      await tx.outboundAllocation.update({ where: { id: allocation.id }, data: { pickedQty: { increment: qty } } });
      await tx.outboundLine.update({ where: { id: line.id }, data: { pickedQty: { increment: qty } } });
      await tx.stockMovement.create({
        data: {
          type: MovementType.PICKING_CONFIRM, batchId: data.batchId,
          sourceLocId: data.locationId, quantity: qty, userId: data.userId,
          referenceDoc: line.order.documentNumber, note: 'Підтверджено відбір: ' + line.product.name,
        },
      });
      return { success: true };
    });
  }

  static async dispatchOrder(orderId: string, userId: string) {
    return inventoryTransaction(async (tx) => {
      const order = await tx.outboundOrder.findUnique({ where: { id: orderId }, include: orderInclude });
      if (!order) throw new AppError('Замовлення не знайдено', 404);
      if (order.status === OrderStatus.COMPLETED) return { success: true };
      if (order.status !== OrderStatus.IN_PROGRESS || order.lines.length === 0 ||
          order.lines.some((line) => !line.pickedQty.equals(line.requestedQty) ||
            line.allocations.length === 0 || line.allocations.some((a) => !a.pickedQty.equals(a.allocatedQty)))) {
        throw new AppError('Відвантаження можливе лише після підтвердження відбору всіх позицій');
      }
      for (const line of order.lines) {
        for (const allocation of line.allocations) {
          await tx.stockMovement.create({
            data: {
              type: MovementType.OUTBOUND_DISPATCH, batchId: allocation.batchId,
              quantity: allocation.pickedQty, userId, referenceDoc: order.documentNumber,
              note: 'Відвантаження відібраного товару; повторного списання залишку немає',
            },
          });
        }
      }
      await tx.outboundOrder.update({
        where: { id: orderId }, data: { status: OrderStatus.COMPLETED, completedAt: new Date() },
      });
      return { success: true, message: 'Замовлення відвантажено' };
    });
  }

  static async cancelOrder(orderId: string, userId: string, reason: string) {
    const cancellationReason = reason.trim();
    if (cancellationReason.length < 3 || cancellationReason.length > 500) {
      throw new AppError('Вкажіть причину скасування від 3 до 500 символів', 400);
    }
    return inventoryTransaction(async (tx) => {
      const order = await tx.outboundOrder.findUnique({ where: { id: orderId }, include: orderInclude });
      if (!order) throw new AppError('Замовлення не знайдено', 404);
      if (order.status === OrderStatus.CANCELLED) return order;
      if (order.status === OrderStatus.COMPLETED) {
        throw new AppError('Відвантажене замовлення можна повернути, але не скасувати');
      }

      for (const line of order.lines) {
        if (order.status === OrderStatus.IN_PROGRESS) {
          const allocated = line.allocations.reduce((sum, a) => sum.plus(a.allocatedQty), new Decimal(0));
          const picked = line.allocations.reduce((sum, a) => sum.plus(a.pickedQty), new Decimal(0));
          if (!allocated.equals(line.requestedQty) || !picked.equals(line.pickedQty)) {
            throw new AppError('План відбору неповний. Перед скасуванням потрібно звірити резерви цього замовлення');
          }
        } else if (line.allocations.length > 0 || line.pickedQty.greaterThan(0)) {
          throw new AppError('Чернетка містить складські операції. Спочатку звірте її резерви');
        }
        for (const allocation of line.allocations) {
          const remaining = allocation.allocatedQty.minus(allocation.pickedQty).minus(allocation.releasedQty);
          if (remaining.isZero()) continue;
          const stock = await tx.stockItem.findUnique({
            where: { batchId_locationId: { batchId: allocation.batchId, locationId: allocation.locationId } },
          });
          if (remaining.isNegative() || !stock || stock.reservedQuantity.lessThan(remaining)) {
            throw new AppError('Резерв не відповідає залишкам. Скасування не виконано; потрібна звірка');
          }
          await tx.stockItem.update({ where: { id: stock.id }, data: { reservedQuantity: { decrement: remaining } } });
          await tx.outboundAllocation.update({ where: { id: allocation.id }, data: { releasedQty: { increment: remaining } } });
          await tx.stockMovement.create({ data: {
            type: MovementType.RESERVATION_RELEASE, batchId: allocation.batchId,
            sourceLocId: allocation.locationId, quantity: remaining, userId,
            referenceDoc: order.documentNumber,
            note: 'Звільнення резерву при скасуванні: ' + cancellationReason + '. Фізичний залишок не змінено',
          } });
        }
      }
      // Picked goods stay outside stock until the worker confirms their physical return.
      return tx.outboundOrder.update({
        where: { id: orderId },
        data: { status: OrderStatus.CANCELLED, cancelledAt: new Date(), cancelledById: userId, cancellationReason },
        include: orderInclude,
      });
    });
  }

  static async returnStock(data: {
    orderId: string; requestId: string; allocationId: string; targetLocationId: string;
    quantity: number; reason: string; userId: string;
  }) {
    const quantity = new Decimal(data.quantity);
    const reason = data.reason.trim();
    if (!quantity.isFinite() || !quantity.greaterThan(0) || quantity.decimalPlaces() > 3) {
      throw new AppError('Кількість повернення має бути додатною, до трьох десяткових знаків', 400);
    }
    if (reason.length < 3 || reason.length > 500) throw new AppError('Вкажіть причину повернення від 3 до 500 символів', 400);

    return inventoryTransaction(async (tx) => {
      const previous = await tx.outboundReturn.findUnique({ where: { id: data.requestId }, include: { allocation: { include: { line: true } } } });
      if (previous) {
        if (previous.allocation.line.orderId !== data.orderId || previous.allocationId !== data.allocationId ||
            previous.locationId !== data.targetLocationId || !previous.quantity.equals(quantity) ||
            previous.reason !== reason || previous.userId !== data.userId) {
          throw new AppError('Цей ID запиту вже використано для іншого повернення');
        }
        return { id: previous.id, success: true };
      }
      const allocation = await tx.outboundAllocation.findUnique({
        where: { id: data.allocationId }, include: { batch: true, line: { include: { order: true } } },
      });
      if (!allocation || allocation.line.orderId !== data.orderId) {
        throw new AppError('Позиція відбору не належить цьому замовленню', 404);
      }
      const order = allocation.line.order;
      if (order.status !== OrderStatus.CANCELLED && order.status !== OrderStatus.COMPLETED) {
        throw new AppError('Повернення доступне для скасованого або відвантаженого замовлення');
      }
      if (allocation.pickedQty.minus(allocation.returnedQty).lessThan(quantity)) {
        throw new AppError('Кількість перевищує фактично відібраний товар, який ще не повернули');
      }
      const location = await tx.location.findUnique({ where: { id: data.targetLocationId } });
      if (!location || location.isBlocked) throw new AppError('Комірка повернення не існує або заблокована');
      const quarantineRequired = order.status === OrderStatus.COMPLETED || allocation.batch.status !== 'ACTIVE' || allocation.batch.expiryDate <= new Date();
      if (quarantineRequired ? location.zone !== 'QUARANTINE' : !['STORAGE', 'PICKING', 'QUARANTINE'].includes(location.zone)) {
        throw new AppError(quarantineRequired ? 'Цей товар потрібно повернути в карантинну зону для перевірки' : 'Оберіть комірку зберігання, відбору або карантину');
      }
      await tx.stockItem.upsert({
        where: { batchId_locationId: { batchId: allocation.batchId, locationId: location.id } },
        update: { quantity: { increment: quantity } },
        create: { batchId: allocation.batchId, locationId: location.id, quantity },
      });
      await tx.outboundAllocation.update({ where: { id: allocation.id }, data: { returnedQty: { increment: quantity } } });
      await tx.outboundReturn.create({ data: {
        id: data.requestId, allocationId: allocation.id, locationId: location.id, quantity, reason, userId: data.userId,
        qualityRequired: location.zone === 'QUARANTINE',
      } });
      await tx.stockMovement.create({ data: {
        type: order.status === OrderStatus.COMPLETED ? MovementType.CUSTOMER_RETURN : MovementType.PICKING_RETURN,
        batchId: allocation.batchId, targetLocId: location.id, quantity, userId: data.userId,
        referenceDoc: order.documentNumber, note: 'Повернення ' + data.requestId + ': ' + reason,
      } });
      return { id: data.requestId, success: true };
    });
  }
}
