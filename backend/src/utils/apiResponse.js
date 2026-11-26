/**
 * Standard JSON Success Envelope Helper
 *
 * Ensures every REST endpoint returns the exact response contract documented in
 * `docs/14-API-REFERENCE.md`:
 *   { success: true, data, message, pagination? }
 */
export function sendSuccess(
  res,
  { statusCode = 200, data = null, message = 'Operation successful', pagination } = {},
) {
  const body = {
    success: true,
    data,
    message,
  };

  if (pagination) {
    body.pagination = pagination;
  }

  return res.status(statusCode).json(body);
}
