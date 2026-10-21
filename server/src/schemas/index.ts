import { z } from 'zod';

export const LoginSchema = z.object({
  email: z.string().email('Некоректний email'),
  password: z.string().min(4, 'Пароль повинен бути не менше 4 символів'),
});

export const ProductCreateSchema = z.object({
  sku: z.string().min(2, 'SKU повинен містити мінімум 2 символи'),
  name: z.string().min(2, 'Назва товару обов’язкова'),
  barcode: z.string().optional(),
  description: z.string().optional(),
  unit: z.string().default('pcs'),
  minStock: z.number().int().nonnegative().default(0),
  categoryId: z.string().uuid().optional(),
});

export const BatchCreateSchema = z.object({
  productId: z.string().uuid('Некоректний ID товару'),
  batchNumber: z.string().min(1, 'Номер партії обов’язковий'),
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
  quantity: z.number().positive('Кількість повинна бути більшою за 0'),
  note: z.string().optional(),
});

export const InboundOrderCreateSchema = z.object({
  documentNumber: z.string().min(1, 'Номер документа обов’язковий'),
  note: z.string().optional(),
  lines: z.array(z.object({
    productId: z.string().uuid(),
    expectedQty: z.number().positive(),
  })).min(1, 'Документ повинен містити хоча б одну позицію'),
});

export const InboundReceiveLineSchema = z.object({
  lineId: z.string().uuid(),
  batchNumber: z.string().min(1, 'Номер партії обов’язковий'),
  expiryDate: z.string().refine((val) => !isNaN(Date.parse(val)), {
    message: 'Некоректна дата терміну придатності',
  }),
  manufactureDate: z.string().optional(),
  receivedQty: z.number().positive('Кількість має бути більше 0'),
  receivingLocationId: z.string().uuid().optional(), // Дефолт: зона RECEIVING
});

export const OutboundOrderCreateSchema = z.object({
  documentNumber: z.string().min(1, 'Номер документа обов’язковий'),
  note: z.string().optional(),
  lines: z.array(z.object({
    productId: z.string().uuid(),
    requestedQty: z.number().positive(),
  })).min(1, 'Документ повинен містити хоча б одну позицію'),
});

export const OutboundPickLineSchema = z.object({
  lineId: z.string().uuid(),
  batchId: z.string().uuid(),
  locationId: z.string().uuid(),
  pickedQty: z.number().positive(),
});
