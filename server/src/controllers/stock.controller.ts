import { Request, Response, NextFunction } from 'express';
import { StockService } from '../services/stock.service.js';

export class StockController {
  static async getCurrentStock(req: Request, res: Response, next: NextFunction) {
    try {
      const productId = req.query.productId as string | undefined;
      const locationId = req.query.locationId as string | undefined;
      const stock = await StockService.getCurrentStock(productId, locationId);
      res.json(stock);
    } catch (err) {
      next(err);
    }
  }

  static async transfer(req: Request, res: Response, next: NextFunction) {
    try {
      const movement = await StockService.transfer({
        ...req.body,
        userId: req.user!.id,
      });
      res.json(movement);
    } catch (err) {
      next(err);
    }
  }

  static async allocateFefo(req: Request, res: Response, next: NextFunction) {
    try {
      const { productId, quantity } = req.body;
      if (!productId || !quantity) {
        res.status(400).json({ error: 'productId та quantity обов’язкові' });
        return;
      }
      const allocations = await StockService.allocateFefo(productId, Number(quantity));
      res.json(allocations);
    } catch (err) {
      next(err);
    }
  }

  static async adjust(req: Request, res: Response, next: NextFunction) {
    try {
      const { batchId, locationId, newQuantity, reason } = req.body;
      if (!batchId || !locationId || newQuantity === undefined || !reason) {
        res.status(400).json({ error: 'batchId, locationId, newQuantity, reason обов’язкові' });
        return;
      }
      const result = await StockService.adjust({
        batchId,
        locationId,
        newQuantity: Number(newQuantity),
        userId: req.user!.id,
        reason,
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  }
}
