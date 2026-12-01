import { Request, Response, NextFunction } from 'express';
import { QualityService } from '../services/quality.service.js';

export class QualityController {
  static async getReturns(_req: Request, res: Response, next: NextFunction) {
    try { res.json(await QualityService.getReturns()); } catch (error) { next(error); }
  }

  static async inspect(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await QualityService.inspect({ ...req.body, returnId: String(req.params.id), inspectorId: req.user!.id });
      res.status(201).json(result);
    } catch (error) { next(error); }
  }

  static async writeOff(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await QualityService.writeOff({ ...req.body, returnId: String(req.params.id), userId: req.user!.id });
      res.status(201).json(result);
    } catch (error) { next(error); }
  }
}
