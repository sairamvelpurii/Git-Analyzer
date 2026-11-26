import jwt from 'jsonwebtoken';
import { config } from '../config/config.js';
import { User } from '../models/User.js';
import { ApiError } from '../utils/apiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ERROR_CODES } from '../utils/constants.js';
import { isTokenRevoked } from '../utils/tokenRevocation.js';

/**
 * Authentication Middleware (`requireAuth`)
 *
 * Verifies the Bearer JWT from the `Authorization` header, ensures the token
 * was not explicitly logged out (`revoked`), loads the corresponding user
 * from MongoDB, and attaches `req.user` + `req.authToken` for downstream handlers.
 */
export const requireAuth = asyncHandler(async (req, _res, next) => {
  const authHeader = req.get('authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new ApiError(
      401,
      ERROR_CODES.UNAUTHORIZED,
      'Missing or malformed Authorization Bearer token',
    );
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    throw new ApiError(401, ERROR_CODES.UNAUTHORIZED, 'Authentication token is empty');
  }

  let decoded;
  try {
    decoded = jwt.verify(token, config.jwtSecret);
  } catch {
    throw new ApiError(
      401,
      ERROR_CODES.UNAUTHORIZED,
      'Authentication token is invalid or expired',
    );
  }

  if (decoded.jti && isTokenRevoked(decoded.jti)) {
    throw new ApiError(
      401,
      ERROR_CODES.UNAUTHORIZED,
      'Session has been logged out. Please sign in again.',
    );
  }

  const user = await User.findById(decoded.sub);
  if (!user) {
    throw new ApiError(
      401,
      ERROR_CODES.UNAUTHORIZED,
      'User associated with this token no longer exists',
    );
  }

  req.user = user;
  req.authToken = {
    jti: decoded.jti,
    exp: decoded.exp,
  };

  return next();
});
