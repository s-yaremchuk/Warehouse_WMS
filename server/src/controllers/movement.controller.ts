import { Request, Response, NextFunction } from 'express';
import { MovementService } from '../services/movement.service.js';
import { MovementQuerySchema } from '../schemas/index.js';
import { AppError } from '../utils/app-error.js';

function query(req: Request) {
  const result = MovementQuerySchema.safeParse(req.query);
  if (!result.success) throw new AppError(result.error.issues[0].message, 400);
  return result.data;
}

export class MovementController {
  static async getAll(req: Request, res: Response, next: NextFunction) {
    try {
      const filters = query(req);
      const movements = await MovementService.getAll({ ...filters, limit: req.query.limit ? filters.limit : 100 });
      res.json(movements);
    } catch (err) {
      next(err);
    }
  }

  static async getPage(req: Request, res: Response, next: NextFunction) {
    try { res.json(await MovementService.getPage(query(req))); }
    catch (error) { next(error); }
  }
}
