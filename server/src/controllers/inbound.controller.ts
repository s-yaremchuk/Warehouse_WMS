import { Request, Response, NextFunction } from 'express';
import { InboundService } from '../services/inbound.service.js';

export class InboundController {
  static async getAllOrders(_req: Request, res: Response, next: NextFunction) {
    try {
      const orders = await InboundService.getAllOrders();
      res.json(orders);
    } catch (err) {
      next(err);
    }
  }

  static async getOrderById(req: Request, res: Response, next: NextFunction) {
    try {
      const order = await InboundService.getOrderById(String(req.params.id));
      res.json(order);
    } catch (err) {
      next(err);
    }
  }

  static async createOrder(req: Request, res: Response, next: NextFunction) {
    try {
      const order = await InboundService.createOrder(req.body);
      res.status(201).json(order);
    } catch (err) {
      next(err);
    }
  }

  static async receiveLine(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await InboundService.receiveLine({
        ...req.body,
        userId: req.user!.id,
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  }
}
