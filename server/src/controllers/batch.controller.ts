import { Request, Response, NextFunction } from 'express';
import { BatchService } from '../services/batch.service.js';
import { BatchStatus } from '@prisma/client';

export class BatchController {
  static async getAll(req: Request, res: Response, next: NextFunction) {
    try {
      const status = req.query.status as BatchStatus | undefined;
      const productId = req.query.productId as string | undefined;
      const expiringSoonDays = req.query.expiringSoonDays
        ? parseInt(req.query.expiringSoonDays as string, 10)
        : undefined;

      const batches = await BatchService.getAll({ status, productId, expiringSoonDays });
      res.json(batches);
    } catch (err) {
      next(err);
    }
  }

  static async getById(req: Request, res: Response, next: NextFunction) {
    try {
      const batch = await BatchService.getById(String(req.params.id));
      res.json(batch);
    } catch (err) {
      next(err);
    }
  }

  static async create(req: Request, res: Response, next: NextFunction) {
    try {
      const batch = await BatchService.create(req.body);
      res.status(201).json(batch);
    } catch (err) {
      next(err);
    }
  }

  static async updateStatus(req: Request, res: Response, next: NextFunction) {
    try {
      const batch = await BatchService.updateStatus(String(req.params.id), req.body.status);
      res.json(batch);
    } catch (err) {
      next(err);
    }
  }
}
