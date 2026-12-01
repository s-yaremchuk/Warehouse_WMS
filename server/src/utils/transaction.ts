import { Prisma } from '@prisma/client';
import { prisma } from '../config/index.js';

// PostgreSQL may abort a serializable transaction when another worker changes
// the same stock. Retry the whole operation, including its availability checks.
export async function inventoryTransaction<T>(work: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await prisma.$transaction(work, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      });
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2034' || attempt >= 2) {
        throw error;
      }
    }
  }
}
