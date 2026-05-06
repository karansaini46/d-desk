import { type Request, type Response, type NextFunction } from "express";
import { Prisma } from "../generated/prisma/client.ts";

export interface ApiError extends Error {
  statusCode?: number;
  code?: string;
}

export function errorHandler(
  err: ApiError,
  _req: Request,
  res: Response,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  _next: NextFunction
): void {
  let statusCode = err.statusCode || 500;
  let message = err.message || "Internal server error";
  let code = err.code;

  // Handle Prisma errors
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    switch (err.code) {
      case "P2002":
        statusCode = 409;
        message = "A record with this value already exists";
        code = err.code;
        break;
      case "P2025":
        statusCode = 404;
        message = "Record not found";
        code = err.code;
        break;
      case "P2003":
        statusCode = 400;
        message = "Foreign key constraint violation";
        code = err.code;
        break;
      case "P2014":
        statusCode = 400;
        message = "Invalid relation operation";
        code = err.code;
        break;
      case "P2021":
        statusCode = 500;
        message =
          "Database table does not exist. Run Prisma migrations against this database.";
        code = err.code;
        break;
      case "P2022":
        statusCode = 500;
        message = "Column does not exist";
        code = err.code;
        break;
      default:
        statusCode = 500;
        message = "Database operation failed";
        code = err.code;
    }
  } else if (err instanceof Prisma.PrismaClientValidationError) {
    statusCode = 400;
    message = "Invalid data provided";
    code = "VALIDATION_ERROR";
  } else if (err instanceof Prisma.PrismaClientUnknownRequestError) {
    statusCode = 500;
    message = "Database operation failed";
    code = "UNKNOWN_DB_ERROR";
  } else if (err instanceof Prisma.PrismaClientRustPanicError) {
    statusCode = 500;
    message = "Database connection error";
    code = "DB_PANIC";
  } else if (err instanceof Prisma.PrismaClientInitializationError) {
    statusCode = 500;
    message = "Database initialization failed";
    code = "DB_INIT_ERROR";
  } else if (err.name === "PrismaClientTransactionError") {
    statusCode = 500;
    message = "Database transaction failed";
    code = "TRANSACTION_ERROR";
  }

  // Handle common HTTP errors
  if (err.name === "ValidationError") {
    statusCode = 400;
    message = err.message;
  } else if (err.name === "UnauthorizedError") {
    statusCode = 401;
    message = "Unauthorized";
  } else if (err.name === "JsonWebTokenError") {
    statusCode = 401;
    message = "Invalid token";
  } else if (err.name === "TokenExpiredError") {
    statusCode = 401;
    message = "Token expired";
  }

  const isDevelopment = process.env.NODE_ENV === "development";

  const errorResponse: {
    error: string;
    code: number;
    details?: { errorCode?: string };
    stack?: string;
  } = {
    error: message,
    code: statusCode,
  };

  if (code) {
    errorResponse.details = { errorCode: code };
  }

  // Include stack trace only in development
  if (isDevelopment && err.stack) {
    errorResponse.stack = err.stack;
  }

  res.status(statusCode).json(errorResponse);
}

export function createError(
  message: string,
  statusCode: number = 500,
  code?: string
): ApiError {
  const error = new Error(message) as ApiError;
  error.statusCode = statusCode;
  error.code = code;
  return error;
}

export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<void>
) {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}
