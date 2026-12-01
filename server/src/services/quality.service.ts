import { MovementType, QualityDecision } from '@prisma/client';
import { Decimal } from '@prisma/client/runtime/library';
import { prisma } from '../config/index.js';
import { AppError } from '../utils/app-error.js';
import { inventoryTransaction } from '../utils/transaction.js';
import { qualityHeldQuantity } from '../utils/quality-hold.js';

const userSelect = { id: true, fullName: true, email: true, role: true } as const;
const inspectionInclude = { inspector: { select: userSelect }, targetLocation: true } as const;

export class QualityService {
  static async getReturns() {
    return prisma.outboundReturn.findMany({
      where: { qualityRequired: true },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      include: {
        location: true,
        user: { select: userSelect },
        allocation: { include: { batch: true, line: { include: { product: true, order: {
          select: { id: true, documentNumber: true, status: true },
        } } } } },
        qualityInspections: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], include: inspectionInclude },
        writeOffs: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], include: { user: { select: userSelect } } },
      },
    });
  }

  static async inspect(data: {
    returnId: string;
    requestId: string;
    decision: QualityDecision;
    quantity: number;
    targetLocationId?: string;
    checks: { identityMatched: boolean; packagingIntact: boolean; conditionAcceptable: boolean };
    note: string;
    inspectorId: string;
  }) {
    const quantity = new Decimal(data.quantity);
    const note = data.note.trim();
    if (!quantity.isFinite() || !quantity.greaterThan(0) || quantity.decimalPlaces() > 3) {
      throw new AppError('Кількість перевірки має бути додатною, до трьох десяткових знаків', 400);
    }
    if (note.length < 3 || note.length > 1000) throw new AppError('Вкажіть висновок перевірки від 3 до 1000 символів', 400);
    if (data.decision !== QualityDecision.APPROVE && data.decision !== QualityDecision.REJECT) throw new AppError('Невідоме рішення перевірки', 400);
    const { identityMatched, packagingIntact, conditionAcceptable } = data.checks;
    if ([identityMatched, packagingIntact, conditionAcceptable].some((value) => typeof value !== 'boolean')) {
      throw new AppError('Заповніть результати перевірки', 400);
    }
    if (data.decision === QualityDecision.APPROVE && (!data.targetLocationId || !identityMatched || !packagingIntact || !conditionAcceptable)) {
      throw new AppError('Для допуску підтвердьте всі перевірки й оберіть цільову комірку', 400);
    }
    if (data.decision === QualityDecision.REJECT && data.targetLocationId) throw new AppError('Відхилений товар залишається в карантині', 400);

    return inventoryTransaction(async (tx) => {
      const previous = await tx.returnQualityInspection.findUnique({ where: { id: data.requestId } });
      if (previous) {
        if (previous.returnId !== data.returnId || previous.decision !== data.decision || !previous.quantity.equals(quantity) ||
            previous.targetLocationId !== (data.targetLocationId || null) || previous.identityMatched !== identityMatched ||
            previous.packagingIntact !== packagingIntact || previous.conditionAcceptable !== conditionAcceptable ||
            previous.note !== note || previous.inspectorId !== data.inspectorId) {
          throw new AppError('Цей ID запиту вже використано для іншої перевірки якості');
        }
        return { id: previous.id, success: true };
      }

      const returned = await tx.outboundReturn.findUnique({
        where: { id: data.returnId },
        include: { location: true, allocation: { include: { batch: true, line: { include: { order: true } } } } },
      });
      if (!returned) throw new AppError('Повернення не знайдено', 404);
      if (!returned.qualityRequired || returned.location.zone !== 'QUARANTINE') {
        throw new AppError('Це повернення не перебуває на перевірці в карантині');
      }
      const pending = returned.quantity.minus(returned.approvedQty).minus(returned.rejectedQty);
      if (pending.lessThan(quantity)) throw new AppError('Кількість перевищує неперевірений залишок цього повернення');
      if (returned.location.isBlocked) throw new AppError('Карантинна комірка заблокована');
      const batch = returned.allocation.batch;
      const stock = await tx.stockItem.findUnique({
        where: { batchId_locationId: { batchId: batch.id, locationId: returned.locationId } },
      });
      const held = await qualityHeldQuantity(tx, batch.id, returned.locationId);
      if (!stock || stock.quantity.minus(stock.reservedQuantity).lessThan(held)) {
        throw new AppError('Карантинний залишок не відповідає поверненням. Потрібна звірка фактичної кількості');
      }

      if (data.decision === QualityDecision.APPROVE) {
        if (batch.status !== 'ACTIVE' || batch.expiryDate <= new Date()) {
          throw new AppError('Допуск можливий лише для активної непростроченої партії');
        }
        const target = await tx.location.findUnique({ where: { id: data.targetLocationId! } });
        if (!target || target.isBlocked || !['STORAGE', 'PICKING'].includes(target.zone)) {
          throw new AppError('Оберіть відкриту комірку зберігання або відбору');
        }
        const remaining = stock.quantity.minus(quantity);
        if (remaining.isZero() && stock.reservedQuantity.isZero()) {
          await tx.stockItem.delete({ where: { id: stock.id } });
        } else {
          await tx.stockItem.update({ where: { id: stock.id }, data: { quantity: remaining } });
        }
        await tx.stockItem.upsert({
          where: { batchId_locationId: { batchId: batch.id, locationId: target.id } },
          update: { quantity: { increment: quantity } },
          create: { batchId: batch.id, locationId: target.id, quantity },
        });
      }
      await tx.outboundReturn.update({ where: { id: returned.id }, data: data.decision === QualityDecision.APPROVE
        ? { approvedQty: { increment: quantity } } : { rejectedQty: { increment: quantity } } });
      await tx.returnQualityInspection.create({ data: {
        id: data.requestId, returnId: returned.id, decision: data.decision, quantity,
        targetLocationId: data.targetLocationId, identityMatched, packagingIntact, conditionAcceptable,
        note, inspectorId: data.inspectorId,
      } });
      await tx.stockMovement.create({ data: {
        type: data.decision === QualityDecision.APPROVE ? MovementType.RETURN_QUALITY_RELEASE : MovementType.RETURN_QUALITY_REJECT,
        batchId: batch.id, sourceLocId: returned.locationId,
        targetLocId: data.targetLocationId, quantity, userId: data.inspectorId,
        referenceDoc: returned.allocation.line.order.documentNumber,
        note: 'Контроль якості ' + data.requestId + ': ' + note + (data.decision === QualityDecision.REJECT ? '. Товар залишається в карантині' : ''),
      } });
      return { id: data.requestId, success: true };
    });
  }

  static async writeOff(data: {
    returnId: string; requestId: string; quantity: number; reason: string; userId: string;
  }) {
    const quantity = new Decimal(data.quantity);
    const reason = data.reason.trim();
    if (!quantity.isFinite() || !quantity.greaterThan(0) || quantity.decimalPlaces() > 3) {
      throw new AppError('Кількість списання має бути додатною, до трьох десяткових знаків', 400);
    }
    if (reason.length < 3 || reason.length > 1000) throw new AppError('Вкажіть причину списання від 3 до 1000 символів', 400);

    return inventoryTransaction(async (tx) => {
      const previous = await tx.returnWriteOff.findUnique({ where: { id: data.requestId } });
      if (previous) {
        if (previous.returnId !== data.returnId || !previous.quantity.equals(quantity) ||
            previous.reason !== reason || previous.userId !== data.userId) {
          throw new AppError('Цей ID запиту вже використано для іншого списання');
        }
        return { id: previous.id, success: true };
      }
      const returned = await tx.outboundReturn.findUnique({
        where: { id: data.returnId },
        include: { location: true, allocation: { include: { line: { include: { order: true } } } } },
      });
      if (!returned) throw new AppError('Повернення не знайдено', 404);
      if (!returned.qualityRequired || returned.location.zone !== 'QUARANTINE') {
        throw new AppError('Списання відхилених повернень можливе лише з карантину');
      }
      const available = returned.rejectedQty.minus(returned.writtenOffQty);
      if (available.lessThan(quantity)) {
        throw new AppError('Кількість перевищує відхилений залишок цього повернення, який ще не списано');
      }
      if (returned.location.isBlocked) throw new AppError('Карантинна комірка заблокована');
      const batchId = returned.allocation.batchId;
      const stock = await tx.stockItem.findUnique({
        where: { batchId_locationId: { batchId, locationId: returned.locationId } },
      });
      const held = await qualityHeldQuantity(tx, batchId, returned.locationId);
      if (!stock || stock.quantity.minus(stock.reservedQuantity).lessThan(held)) {
        throw new AppError('Карантинний залишок не відповідає поверненням. Перед списанням потрібна звірка');
      }
      const remaining = stock.quantity.minus(quantity);
      if (remaining.isZero() && stock.reservedQuantity.isZero()) {
        await tx.stockItem.delete({ where: { id: stock.id } });
      } else {
        await tx.stockItem.update({ where: { id: stock.id }, data: { quantity: remaining } });
      }
      await tx.outboundReturn.update({ where: { id: returned.id }, data: { writtenOffQty: { increment: quantity } } });
      await tx.returnWriteOff.create({ data: {
        id: data.requestId, returnId: returned.id, quantity, reason, userId: data.userId,
      } });
      await tx.stockMovement.create({ data: {
        id: data.requestId, type: MovementType.WRITE_OFF, batchId, sourceLocId: returned.locationId,
        quantity, userId: data.userId, referenceDoc: returned.allocation.line.order.documentNumber,
        note: reason,
      } });
      return { id: data.requestId, success: true };
    });
  }
}
