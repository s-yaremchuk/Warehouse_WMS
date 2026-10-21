import { prisma } from '../config/index.js';
import { MovementType } from '@prisma/client';

export class MovementService {
  static async getAll(filters?: {
    batchId?: string;
    userId?: string;
    type?: MovementType;
    limit?: number;
  }) {
    return prisma.stockMovement.findMany({
      where: {
        AND: [
          filters?.batchId ? { batchId: filters.batchId } : {},
          filters?.userId ? { userId: filters.userId } : {},
          filters?.type ? { type: filters.type } : {},
        ],
      },
      include: {
        batch: {
          include: {
            product: true,
          },
        },
        sourceLoc: true,
        targetLoc: true,
        user: {
          select: {
            id: true,
            fullName: true,
            email: true,
            role: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: filters?.limit || 100,
    });
  }
}
