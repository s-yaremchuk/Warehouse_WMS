import { prisma } from '../config/index.js';
import { Prisma, type MovementType } from '@prisma/client';

type MovementFilters = {
  batchId?: string; userId?: string; type?: MovementType; limit?: number;
  search?: string; from?: string; to?: string; cursor?: string;
};
const include = {
  batch: { include: { product: true } }, sourceLoc: true, targetLoc: true,
  user: { select: { id: true, fullName: true, email: true, role: true } },
} satisfies Prisma.StockMovementInclude;

function where(filters: MovementFilters): Prisma.StockMovementWhereInput {
  const search = filters.search?.trim();
  return {
    ...(filters.batchId ? { batchId: filters.batchId } : {}),
    ...(filters.userId ? { userId: filters.userId } : {}),
    ...(filters.type ? { type: filters.type } : {}),
    ...(filters.from || filters.to ? { createdAt: {
      ...(filters.from ? { gte: new Date(filters.from) } : {}),
      ...(filters.to ? { lt: new Date(filters.to) } : {}),
    } } : {}),
    ...(search ? { OR: [
      { referenceDoc: { contains: search, mode: 'insensitive' } },
      { note: { contains: search, mode: 'insensitive' } },
      { batch: { batchNumber: { contains: search, mode: 'insensitive' } } },
      { batch: { product: { OR: [
        { name: { contains: search, mode: 'insensitive' } },
        { sku: { contains: search, mode: 'insensitive' } },
        { barcode: { contains: search, mode: 'insensitive' } },
      ] } } },
      { sourceLoc: { code: { contains: search, mode: 'insensitive' } } },
      { targetLoc: { code: { contains: search, mode: 'insensitive' } } },
      { user: { fullName: { contains: search, mode: 'insensitive' } } },
    ] } : {}),
  };
}

export class MovementService {
  // Keep the array endpoint compatible with the overview and existing clients.
  static async getAll(filters: MovementFilters = {}) {
    return prisma.stockMovement.findMany({
      where: where(filters), include,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: filters.limit || 100,
    });
  }

  static async getPage(filters: MovementFilters = {}) {
    const limit = filters.limit || 50;
    const rows = await prisma.stockMovement.findMany({
      where: where(filters), include, take: limit + 1,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      ...(filters.cursor ? { cursor: { id: filters.cursor }, skip: 1 } : {}),
    });
    const items = rows.slice(0, limit);
    return { items, nextCursor: rows.length > limit ? items[items.length - 1].id : null };
  }
}
