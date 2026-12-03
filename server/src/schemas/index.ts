import { z } from 'zod';
import { MovementType } from '@prisma/client';

const quantity = z.number().finite().positive('Кількість має бути більшою за 0').multipleOf(0.001, 'Допускається не більше трьох десяткових знаків');

export const LoginSchema = z.object({
  email: z.string().email('Некоректний email'),
  password: z.string().min(4, 'Пароль повинен бути не менше 4 символів'),
});

export const ProductCreateSchema = z.object({
  sku: z.string().trim().min(2, 'SKU повинен містити мінімум 2 символи'),
  name: z.string().trim().min(2, 'Назва товару обов’язкова'),
  barcode: z.string().trim().min(1).optional(),
  description: z.string().optional(),
  unit: z.string().default('pcs'),
  minStock: z.number().int().nonnegative().default(0),
  categoryId: z.string().uuid().optional(),
});

export const ProductUpdateSchema = ProductCreateSchema.omit({ sku: true, barcode: true }).partial().extend({
  barcode: z.string().trim().min(1).nullable().optional(),
});

export const BatchCreateSchema = z.object({
  productId: z.string().uuid('Некоректний ID товару'),
  batchNumber: z.string().trim().min(1, 'Номер партії обов’язковий'),
  expiryDate: z.string().refine((val) => !isNaN(Date.parse(val)), {
    message: 'Некоректна дата закінчення терміну придатності (ISO 8601)',
  }),
  manufactureDate: z.string().optional().refine((val) => !val || !isNaN(Date.parse(val)), {
    message: 'Некоректна дата виробництва',
  }),
  supplierId: z.string().uuid().optional(),
  certificateUrl: z.string().optional(),
});

export const BatchStatusUpdateSchema = z.object({
  status: z.enum(['ACTIVE', 'QUARANTINE', 'EXPIRED', 'BLOCKED']),
});

export const LocationCreateSchema = z.object({
  code: z.string().min(2, 'Код комірки обов’язковий (напр. A-01-02-1)'),
  zone: z.enum(['RECEIVING', 'STORAGE', 'PICKING', 'SHIPPING', 'QUARANTINE']).default('STORAGE'),
  aisle: z.string().optional(),
  rack: z.string().optional(),
  shelf: z.string().optional(),
  bin: z.string().optional(),
  barcode: z.string().min(2, 'Штрихкод комірки обов’язковий'),
  maxWeightKg: z.number().positive().optional(),
});

export const StockTransferSchema = z.object({
  batchId: z.string().uuid('Некоректний ID партії'),
  sourceLocationId: z.string().uuid('Некоректний ID вихідної комірки'),
  targetLocationId: z.string().uuid('Некоректний ID цільової комірки'),
  quantity,
  note: z.string().optional(),
});

export const InboundOrderCreateSchema = z.object({
  documentNumber: z.string().trim().min(1, 'Номер документа обов’язковий'),
  note: z.string().optional(),
  lines: z.array(z.object({
    productId: z.string().uuid(),
    expectedQty: quantity,
  })).min(1, 'Документ повинен містити хоча б одну позицію'),
});

export const InboundReceiveLineSchema = z.object({
  lineId: z.string().uuid(),
  batchNumber: z.string().trim().min(1, 'Номер партії обов’язковий'),
  expiryDate: z.string().refine((val) => !isNaN(Date.parse(val)), {
    message: 'Некоректна дата терміну придатності',
  }),
  manufactureDate: z.string().optional(),
  receivedQty: quantity,
  receivingLocationId: z.string().uuid().optional(), // Дефолт: зона RECEIVING
});

export const OutboundOrderCreateSchema = z.object({
  documentNumber: z.string().trim().min(1, 'Номер документа обов’язковий'),
  note: z.string().optional(),
  lines: z.array(z.object({
    productId: z.string().uuid(),
    requestedQty: quantity,
  })).min(1, 'Документ повинен містити хоча б одну позицію'),
});

export const OutboundPickLineSchema = z.object({
  lineId: z.string().uuid(),
  batchId: z.string().uuid(),
  locationId: z.string().uuid(),
  pickedQty: quantity,
});

export const OutboundCancelSchema = z.object({
  reason: z.string().trim().min(3, 'Вкажіть причину скасування').max(500),
});

export const OutboundReturnSchema = z.object({
  requestId: z.string().uuid('Некоректний ID запиту повернення'),
  allocationId: z.string().uuid('Некоректний ID позиції відбору'),
  targetLocationId: z.string().uuid('Оберіть комірку для повернення'),
  quantity,
  reason: z.string().trim().min(3, 'Вкажіть причину повернення').max(500),
});

export const ReturnQualityInspectionSchema = z.object({
  requestId: z.string().uuid(),
  decision: z.enum(['APPROVE', 'REJECT']),
  quantity,
  targetLocationId: z.string().uuid().optional(),
  checks: z.object({
    identityMatched: z.boolean(),
    packagingIntact: z.boolean(),
    conditionAcceptable: z.boolean(),
  }),
  note: z.string().trim().min(3, 'Вкажіть висновок перевірки').max(1000),
});

export const ReturnWriteOffSchema = z.object({
  requestId: z.string().uuid(),
  quantity,
  reason: z.string().trim().min(3, 'Вкажіть причину списання').max(1000),
});

export const StockAdjustSchema = z.object({
  batchId: z.string().uuid(),
  locationId: z.string().uuid(),
  newQuantity: z.number().finite().nonnegative().multipleOf(0.001),
  reason: z.string().trim().min(3, 'Вкажіть причину коригування (щонайменше 3 символи)'),
});

export const StockAllocateSchema = z.object({ orderId: z.string().uuid() });

export const StockWriteOffSchema = z.object({
  requestId: z.string().uuid(),
  batchId: z.string().uuid(),
  locationId: z.string().uuid(),
  quantity,
  reason: z.string().trim().min(3, 'Вкажіть причину списання').max(1000),
});

export const MovementQuerySchema = z.object({
  batchId: z.string().uuid().optional(),
  userId: z.string().uuid().optional(),
  type: z.nativeEnum(MovementType).optional(),
  search: z.string().trim().max(200).optional(),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  cursor: z.string().uuid().optional(),
}).refine((value) => !value.from || !value.to || new Date(value.from).getTime() < new Date(value.to).getTime(), {
  message: 'Початок періоду має передувати його закінченню',
});
