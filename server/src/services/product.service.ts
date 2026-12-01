import { prisma } from '../config/index.js';
import { AppError } from '../utils/app-error.js';

export class ProductService {
  static async getAll(search?: string, categoryId?: string) {
    return prisma.product.findMany({
      where: {
        AND: [
          search
            ? {
                OR: [
                  { name: { contains: search, mode: 'insensitive' } },
                  { sku: { contains: search, mode: 'insensitive' } },
                  { barcode: { contains: search, mode: 'insensitive' } },
                ],
              }
            : {},
          categoryId ? { categoryId } : {},
        ],
      },
      include: {
        category: true,
        batches: {
          select: {
            id: true,
            batchNumber: true,
            expiryDate: true,
            status: true,
            stockItems: {
              select: {
                quantity: true,
                reservedQuantity: true,
              },
            },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  static async getById(id: string) {
    const product = await prisma.product.findUnique({
      where: { id },
      include: {
        category: true,
        batches: {
          include: {
            supplier: true,
            stockItems: {
              include: {
                location: true,
              },
            },
          },
        },
      },
    });

    if (!product) throw new AppError('Товар не знайдено', 404);
    return product;
  }

  static async create(data: {
    sku: string;
    name: string;
    barcode?: string;
    description?: string;
    unit?: string;
    minStock?: number;
    categoryId?: string;
  }) {
    return prisma.product.create({
      data: {
        sku: data.sku,
        name: data.name,
        barcode: data.barcode,
        description: data.description,
        unit: data.unit || 'pcs',
        minStock: data.minStock || 0,
        categoryId: data.categoryId,
      },
    });
  }

  static async update(
    id: string,
    data: {
      name?: string;
      barcode?: string | null;
      description?: string;
      unit?: string;
      minStock?: number;
      categoryId?: string;
    }
  ) {
    return prisma.product.update({
      where: { id },
      data,
    });
  }
}
