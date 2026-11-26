/**
 * Wraps an async Express route handler or middleware so rejected promises
 * are automatically passed to Express's `next(err)` error pipeline.
 *
 * Without this, an unhandled async rejection could hang the HTTP request or crash Node.
 */
export function asyncHandler(fn) {
  return function wrappedHandler(req, res, next) {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}
