import { Request, Response, NextFunction } from 'express';
import { OutboundService } from '../services/outbound.service.js';

export class OutboundController {
  static async getAllOrders(_req: Request, res: Response, next: NextFunction) {
    try {
      const orders = await OutboundService.getAllOrders();
      res.json(orders);
    } catch (err) {
      next(err);
    }
  }

  static async getOrderById(req: Request, res: Response, next: NextFunction) {
    try {
      const order = await OutboundService.getOrderById(String(req.params.id));
      res.json(order);
    } catch (err) {
      next(err);
    }
  }

  static async createOrder(req: Request, res: Response, next: NextFunction) {
    try {
      const order = await OutboundService.createOrder(req.body);
      res.status(201).json(order);
    } catch (err) {
      next(err);
    }
  }

  static async allocateOrder(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await OutboundService.allocateOrder(String(req.params.id), req.user!.id);
      res.json(result);
    } catch (err) {
      next(err);
    }
  }

  static async pickLine(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await OutboundService.pickLine({
        ...req.body,
        orderId: String(req.params.id),
        userId: req.user!.id,
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  }

  static async dispatchOrder(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await OutboundService.dispatchOrder(String(req.params.id), req.user!.id);
      res.json(result);
    } catch (err) {
      next(err);
    }
  }

  static async cancelOrder(req: Request, res: Response, next: NextFunction) {
    try {
      res.json(await OutboundService.cancelOrder(String(req.params.id), req.user!.id, req.body.reason));
    } catch (err) {
      next(err);
    }
  }

  static async returnStock(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await OutboundService.returnStock({ ...req.body, orderId: String(req.params.id), userId: req.user!.id });
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  }
}
