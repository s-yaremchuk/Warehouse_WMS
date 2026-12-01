import { prisma } from '../config/index.js';
import { BatchStatus } from '@prisma/client';
import { AppError } from '../utils/app-error.js';

export class BatchService {
  static async getAll(filters?: { status?: BatchStatus; productId?: string; expiringSoonDays?: number }) {
    const whereClause: any = {};

    if (filters?.status) {
      whereClause.status = filters.status;
    }
    if (filters?.productId) {
      whereClause.productId = filters.productId;
    }
    if (filters?.expiringSoonDays) {
      const targetDate = new Date();
      targetDate.setDate(targetDate.getDate() + filters.expiringSoonDays);
      whereClause.expiryDate = {
        lte: targetDate,
      };
    }

    return prisma.batch.findMany({
      where: whereClause,
      include: {
        product: true,
        supplier: true,
        stockItems: {
          include: {
            location: true,
          },
        },
      },
      orderBy: { expiryDate: 'asc' },
    });
  }

  static async getById(id: string) {
    const batch = await prisma.batch.findUnique({
      where: { id },
      include: {
        product: true,
        supplier: true,
        stockItems: {
          include: { location: true },
        },
        movements: {
          include: { user: { select: { id: true, fullName: true, email: true, role: true } }, sourceLoc: true, targetLoc: true },
          orderBy: { createdAt: 'desc' },
        },
      },
    });

    if (!batch) throw new AppError('Партію не знайдено', 404);
    return batch;
  }

  static async updateStatus(id: string, status: BatchStatus) {
    return prisma.batch.update({
      where: { id },
      data: { status },
    });
  }

  static async create(data: {
    productId: string;
    batchNumber: string;
    expiryDate: string;
    manufactureDate?: string;
    supplierId?: string;
    certificateUrl?: string;
  }) {
    return prisma.batch.create({
      data: {
        productId: data.productId,
        batchNumber: data.batchNumber,
        expiryDate: new Date(data.expiryDate),
        manufactureDate: data.manufactureDate ? new Date(data.manufactureDate) : null,
        supplierId: data.supplierId,
        certificateUrl: data.certificateUrl,
      },
    });
  }
}
