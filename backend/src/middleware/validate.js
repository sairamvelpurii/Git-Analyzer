import { ApiError } from '../utils/apiError.js';
import { ERROR_CODES } from '../utils/constants.js';

/**
 * Zod Validation Middleware Factory
 *
 * Validates `req.body`, `req.query`, and `req.params` before controllers run.
 * Note: Express 5 defines `req.query` as a read-only getter, so parsed query/params
 * values are placed on `req.validated` (while `req.body` is safely updated with stripped data).
 *
 * @param {{ body?: import('zod').ZodTypeAny, query?: import('zod').ZodTypeAny, params?: import('zod').ZodTypeAny }} schemas
 */
export function validate(schemas) {
  return function validateRequest(req, _res, next) {
    const details = [];
    const validated = {};

    for (const part of ['params', 'query', 'body']) {
      const schema = schemas[part];
      if (!schema) continue;

      const parsed = schema.safeParse(req[part] ?? {});
      if (!parsed.success) {
        for (const issue of parsed.error.issues) {
          details.push({
            field: issue.path.length > 0 ? issue.path.join('.') : part,
            message: issue.message,
          });
        }
      } else {
        validated[part] = parsed.data;
        if (part === 'body') {
          req.body = parsed.data;
        }
      }
    }

    if (details.length > 0) {
      return next(
        new ApiError(
          400,
          ERROR_CODES.VALIDATION_ERROR,
          'Request validation failed',
          details,
        ),
      );
    }

    req.validated = validated;
    return next();
  };
}
