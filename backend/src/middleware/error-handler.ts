import { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";
import { Prisma } from "@prisma/client";
import { MulterError } from "multer";
import { AppError } from "../utils/app-error";
import { logger } from "../config/logger";
import { isProduction } from "../config/env";

export function notFoundHandler(req: Request, res: Response) {
  res.status(404).json({
    success: false,
    message: `Route not found: ${req.method} ${req.originalUrl}`,
  });
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction) {
  if (err instanceof ZodError) {
    return res.status(400).json({
      success: false,
      message: "Validation failed",
      errors: err.flatten().fieldErrors,
    });
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === "P2002") {
      return res.status(409).json({
        success: false,
        message: `A record with this ${(err.meta?.target as string[])?.join(", ") ?? "value"} already exists`,
      });
    }
    if (err.code === "P2025") {
      return res.status(404).json({ success: false, message: "Resource not found" });
    }
  }

  if (err instanceof Prisma.PrismaClientValidationError) {
    logger.error({ err }, "Prisma validation error");
    return res.status(500).json({
      success: false,
      message: "Something went wrong while processing your request.",
    });
  }

  if (err instanceof AppError) {
    if (!err.isOperational || err.statusCode >= 500) {
      logger.error({ err }, err.message);
    }
    return res.status(err.statusCode).json({
      success: false,
      message: err.message,
      ...(err.details ? { errors: err.details } : {}),
    });
  }

  if (err instanceof MulterError) {
    const tooLarge = err.code === "LIMIT_FILE_SIZE";
    return res.status(tooLarge ? 413 : 400).json({
      success: false,
      message: tooLarge ? "The uploaded file is too large" : `Upload failed: ${err.message}`,
    });
  }

  // body-parser / http-errors client errors (malformed JSON, payload too large …) carry their own
  // 4xx status; without this they would be reported as 500s.
  const httpError = err as { status?: unknown; statusCode?: unknown; expose?: unknown } | null;
  const httpStatus = typeof httpError?.status === "number" ? httpError.status : httpError?.statusCode;
  if (typeof httpStatus === "number" && httpStatus >= 400 && httpStatus < 500 && httpError?.expose === true) {
    return res.status(httpStatus).json({
      success: false,
      message: httpStatus === 413 ? "The request body is too large" : httpStatus === 400 ? "Malformed request body" : (err as Error).message,
    });
  }

  logger.error({ err }, "Unhandled error");
  return res.status(500).json({
    success: false,
    message: isProduction ? "Internal server error" : (err as Error)?.message ?? "Internal server error",
    ...(isProduction ? {} : { stack: (err as Error)?.stack }),
  });
}
