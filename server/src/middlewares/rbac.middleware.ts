import { Request, Response, NextFunction } from 'express';
import { Role } from '@prisma/client';

export const authorize = (allowedRoles: Role[]) => {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Користувач не авторизований' });
      return;
    }

    if (!allowedRoles.includes(req.user.role)) {
      res.status(403).json({ 
        error: `Доступ заборонено. Ваша роль (${req.user.role}) не має прав на виконання цієї операції.` 
      });
      return;
    }

    next();
  };
};
