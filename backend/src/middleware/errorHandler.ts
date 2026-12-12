import { Request, Response, NextFunction } from 'express';
import { Prisma } from '@prisma/client';

export class AppError extends Error {
  statusCode: number;
  isOperational: boolean;
  /** Machine-readable reason the UI can act on (e.g. "email_unverified"). */
  code?: string;
  /** Extra fields sent with the error (keep them safe to show the caller). */
  details?: Record<string, unknown>;

  constructor(message: string, statusCode: number = 500, code?: string, details?: Record<string, unknown>) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    this.isOperational = true;
    Error.captureStackTrace(this, this.constructor);
  }
}

/** Map Prisma errors to HTTP status codes (replaces Mongoose CastError / duplicate key handling). */
const fromPrisma = (err: unknown): { status: number; message: string } | null => {
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    switch (err.code) {
      case 'P2002':
        return { status: 409, message: `Duplicate value for ${(err.meta?.target as string[] | undefined)?.join(', ') || 'unique field'}` };
      case 'P2025':
        return { status: 404, message: 'Record not found' };
      case 'P2003':
        return { status: 400, message: 'Related record not found' };
      case 'P2023':
        return { status: 400, message: 'Invalid id' };
    }
  }
  if (err instanceof Prisma.PrismaClientValidationError) {
    return { status: 400, message: 'Invalid request data' };
  }
  return null;
};

export const errorHandler = (
  err: Error | AppError,
  req: Request,
  res: Response,
  _next: NextFunction
): void => {
  const mapped = fromPrisma(err);
  const statusCode = err instanceof AppError ? err.statusCode : mapped?.status ?? 500;
  const message = mapped?.message || err.message || 'Internal server error';

  console.error('Error:', {
    message: err.message,
    stack: process.env.NODE_ENV === 'development' ? err.stack : undefined,
    url: req.url,
    method: req.method,
  });

  res.status(statusCode).json({
    error: message,
    ...(err instanceof AppError && err.code ? { code: err.code } : {}),
    ...(err instanceof AppError && err.details ? err.details : {}),
    ...(process.env.NODE_ENV === 'development' && { stack: err.stack }),
  });
};

export const notFoundHandler = (req: Request, res: Response): void => {
  res.status(404).json({ error: 'Route not found' });
};
