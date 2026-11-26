/**
 * Custom Operational Error Class (`ApiError`)
 *
 * Controllers and services throw `ApiError` for predictable client/upstream failures
 * (e.g., 401 unauthorized, 404 not found, 409 email already registered).
 * The global `errorHandler` middleware catches these and formats a consistent JSON envelope.
 */
export class ApiError extends Error {
  /**
   * @param {number} statusCode - HTTP status code (e.g., 400, 401, 404, 409)
   * @param {string} code - Machine-readable error code (see `constants.js`)
   * @param {string} message - Human-readable explanation safe to show to clients
   * @param {Array<{ field?: string, message: string }>} [details=[]] - Optional field validation errors
   */
  constructor(statusCode, code, message, details = []) {
    super(message);
    this.name = 'ApiError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    this.isOperational = true;

    Error.captureStackTrace?.(this, this.constructor);
  }
}
