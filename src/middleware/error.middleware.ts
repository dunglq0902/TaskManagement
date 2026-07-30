import { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import { Prisma } from '@prisma/client';
import { logger } from './logging.middleware';

/**
 * Global error handling middleware.
 * Centralizes error responses per Section 7.3 of the design doc.
 */
export function globalErrorHandler(
  err: Error & { statusCode?: number },
  req: Request,
  res: Response,
  _next: NextFunction
): void {
  // 1. Zod Validation Errors → 400
  if (err instanceof ZodError) {
    res.status(400).json({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Dữ liệu đầu vào không hợp lệ',
        details: err.errors.map((e) => ({
          field: e.path.join('.'),
          message: e.message,
        })),
      },
    });
    return;
  }

  // 2. Prisma Unique Constraint Violation → 409
  if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
    res.status(409).json({
      success: false,
      error: { code: 'CONFLICT', message: 'Dữ liệu bị trùng lặp trong hệ thống' },
    });
    return;
  }

  // 3. Prisma Record Not Found → 404
  if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2025') {
    res.status(404).json({
      success: false,
      error: { code: 'NOT_FOUND', message: 'Không tìm thấy tài nguyên' },
    });
    return;
  }

  // 4. JWT Errors → 401
  if (err.name === 'UnauthorizedError' || err.name === 'JsonWebTokenError' || err.name === 'TokenExpiredError') {
    res.status(401).json({
      success: false,
      error: { code: 'UNAUTHORIZED', message: 'Token xác thực không hợp lệ hoặc đã hết hạn' },
    });
    return;
  }

  // 5. Application-level errors with custom statusCode
  if (err.statusCode) {
    res.status(err.statusCode).json({
      success: false,
      error: { code: 'APP_ERROR', message: err.message },
    });
    return;
  }

  // 6. Unhandled Server Error → 500
  logger.error({ err, method: req.method, path: req.path }, '[Unhandled Error]');
  res.status(500).json({
    success: false,
    error: { code: 'INTERNAL_SERVER_ERROR', message: 'Có lỗi xảy ra phía máy chủ' },
  });
}
