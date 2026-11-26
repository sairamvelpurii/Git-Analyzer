import { config } from '../config/config.js';
import { ApiError } from '../utils/apiError.js';
import { ERROR_CODES } from '../utils/constants.js';
import { logger } from '../utils/logger.js';

/**
 * Catches unmatched Express routes and passes a structured 404 ApiError.
 */
export function notFoundHandler(req, _res, next) {
  next(
    new ApiError(
      404,
      ERROR_CODES.NOT_FOUND,
      `Endpoint ${req.method} ${req.originalUrl} not found`,
    ),
  );
}

/**
 * Centralized 4-Argument Express Error Handler
 *
 * Always formats failures using the standard envelope:
 *   { success: false, error: { code, message, details } }
 */
export function errorHandler(err, req, res, _next) {
  let statusCode = err.statusCode || 500;
  let code = err.code || ERROR_CODES.INTERNAL_ERROR;
  let message = err.message || 'An unexpected internal error occurred';
  let details = Array.isArray(err.details) ? err.details : [];

  // Malformed JSON payload from express.json()
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    statusCode = 400;
    code = ERROR_CODES.VALIDATION_ERROR;
    message = 'Malformed JSON request body';
  }

  // Mongoose invalid ObjectId cast error
  if (err.name === 'CastError') {
    statusCode = 400;
    code = ERROR_CODES.INVALID_ID;
    message = `Invalid identifier format for ${err.path}`;
  }

  // Mongoose schema validation error
  if (err.name === 'ValidationError') {
    statusCode = 400;
    code = ERROR_CODES.VALIDATION_ERROR;
    message = 'Database validation failed';
    details = Object.values(err.errors || {}).map((e) => ({
      field: e.path,
      message: e.message,
    }));
  }

  // MongoDB unique index violation (e.g., duplicate email)
  if (err.code === 11000) {
    statusCode = 409;
    const duplicateField = Object.keys(err.keyPattern || {})[0] || 'resource';
    code =
      duplicateField === 'email'
        ? ERROR_CODES.EMAIL_ALREADY_EXISTS
        : ERROR_CODES.CONFLICT;
    message =
      duplicateField === 'email'
        ? 'An account with this email already exists'
        : `Duplicate value for ${duplicateField}`;
  }

  if (statusCode >= 500) {
    logger.error('Unhandled server error', {
      method: req.method,
      path: req.originalUrl,
      message: err.message,
      stack: config.isProduction ? undefined : err.stack,
    });

    // Never leak internal server stack traces or DB details in production
    if (config.isProduction) {
      message = 'Internal server error';
    }
  }

  return res.status(statusCode).json({
    success: false,
    error: {
      code,
      message,
      details,
    },
  });
}
