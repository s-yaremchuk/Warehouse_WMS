import { prisma } from '../config/index.js';
import { ZoneType } from '@prisma/client';
import { AppError } from '../utils/app-error.js';

export class LocationService {
  static async getAll(zone?: ZoneType) {
    return prisma.location.findMany({
      where: zone ? { zone } : {},
      include: {
        stockItems: {
          include: {
            batch: {
              include: {
                product: true,
              },
            },
          },
        },
      },
      orderBy: { code: 'asc' },
    });
  }

  static async getById(id: string) {
    const loc = await prisma.location.findUnique({
      where: { id },
      include: {
        stockItems: {
          include: {
            batch: {
              include: {
                product: true,
              },
            },
          },
        },
      },
    });
    if (!loc) throw new AppError('Комірку не знайдено', 404);
    return loc;
  }

  static async getByBarcode(barcode: string) {
    const loc = await prisma.location.findUnique({
      where: { barcode },
      include: {
        stockItems: {
          include: {
            batch: {
              include: {
                product: true,
              },
            },
          },
        },
      },
    });
    if (!loc) throw new AppError(`Комірку зі штрихкодом ${barcode} не знайдено`, 404);
    return loc;
  }

  static async create(data: {
    code: string;
    zone: ZoneType;
    aisle?: string;
    rack?: string;
    shelf?: string;
    bin?: string;
    barcode: string;
    maxWeightKg?: number;
  }) {
    return prisma.location.create({
      data: {
        code: data.code,
        zone: data.zone,
        aisle: data.aisle,
        rack: data.rack,
        shelf: data.shelf,
        bin: data.bin,
        barcode: data.barcode,
        maxWeightKg: data.maxWeightKg,
      },
    });
  }

  static async toggleBlock(id: string) {
    const loc = await this.getById(id);
    return prisma.location.update({
      where: { id },
      data: { isBlocked: !loc.isBlocked },
    });
  }
}
