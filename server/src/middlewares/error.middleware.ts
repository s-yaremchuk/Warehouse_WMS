import { Request, Response, NextFunction } from 'express';
import { Prisma } from '@prisma/client';

export const errorHandler = (
  err: any,
  _req: Request,
  res: Response,
  _next: NextFunction
): void => {
  console.error('[Error Middleware]:', err);

  const prismaErrors: Record<string, [number, string]> = {
    P2002: [409, 'Запис із таким унікальним значенням уже існує'],
    P2025: [404, 'Запис не знайдено'],
    P2003: [409, 'Операція посилається на відсутній або пов’язаний запис'],
    P2034: [409, 'Залишки змінив інший працівник. Повторіть операцію'],
  };
  const mapped = err instanceof Prisma.PrismaClientKnownRequestError ? prismaErrors[err.code] : undefined;
  const statusCode = mapped?.[0] || err.statusCode || 500;
  const message = mapped?.[1] || (statusCode < 500 ? err.message : 'Внутрішня помилка сервера');

  res.status(statusCode).json({
    error: message,
    ...(process.env.NODE_ENV === 'development' && { stack: err.stack })
  });
};
