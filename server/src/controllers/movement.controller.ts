import { Request, Response, NextFunction } from 'express';
import { MovementService } from '../services/movement.service.js';
import { MovementType } from '@prisma/client';

export class MovementController {
  static async getAll(req: Request, res: Response, next: NextFunction) {
    try {
      const batchId = req.query.batchId as string | undefined;
      const userId = req.query.userId as string | undefined;
      const type = req.query.type as MovementType | undefined;
      const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : undefined;

      const movements = await MovementService.getAll({ batchId, userId, type, limit });
      res.json(movements);
    } catch (err) {
      next(err);
    }
  }
}
