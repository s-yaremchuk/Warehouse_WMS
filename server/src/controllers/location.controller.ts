import { Request, Response, NextFunction } from 'express';
import { LocationService } from '../services/location.service.js';
import { ZoneType } from '@prisma/client';

export class LocationController {
  static async getAll(req: Request, res: Response, next: NextFunction) {
    try {
      const zone = req.query.zone as ZoneType | undefined;
      const locations = await LocationService.getAll(zone);
      res.json(locations);
    } catch (err) {
      next(err);
    }
  }

  static async getById(req: Request, res: Response, next: NextFunction) {
    try {
      const location = await LocationService.getById(String(req.params.id));
      res.json(location);
    } catch (err) {
      next(err);
    }
  }

  static async getByBarcode(req: Request, res: Response, next: NextFunction) {
    try {
      const location = await LocationService.getByBarcode(String(req.params.barcode));
      res.json(location);
    } catch (err) {
      next(err);
    }
  }

  static async create(req: Request, res: Response, next: NextFunction) {
    try {
      const location = await LocationService.create(req.body);
      res.status(201).json(location);
    } catch (err) {
      next(err);
    }
  }

  static async toggleBlock(req: Request, res: Response, next: NextFunction) {
    try {
      const location = await LocationService.toggleBlock(String(req.params.id));
      res.json(location);
    } catch (err) {
      next(err);
    }
  }
}
