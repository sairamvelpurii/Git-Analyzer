import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { config } from '../config/config.js';
import { User } from '../models/User.js';
import { ApiError } from '../utils/apiError.js';
import { ERROR_CODES } from '../utils/constants.js';
import { revokeToken } from '../utils/tokenRevocation.js';

const BCRYPT_SALT_ROUNDS = 12;

/**
 * Signs a stateless HS256 JWT containing a unique `jti` for logout revocation support.
 */
function signAccessToken(user) {
  return jwt.sign(
    {
      sub: user._id.toString(),
      email: user.email,
      role: user.role,
    },
    config.jwtSecret,
    {
      expiresIn: config.jwtExpiresIn,
      jwtid: crypto.randomUUID(),
    },
  );
}

/**
 * Registers a new user account, hashes the password, and issues a JWT.
 */
export async function registerUser({ name, email, password }) {
  const normalizedEmail = email.trim().toLowerCase();

  const existing = await User.findOne({ email: normalizedEmail });
  if (existing) {
    throw new ApiError(
      409,
      ERROR_CODES.EMAIL_ALREADY_EXISTS,
      'An account with this email already exists',
    );
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_SALT_ROUNDS);

  const user = await User.create({
    name: name.trim(),
    email: normalizedEmail,
    passwordHash,
  });

  const token = signAccessToken(user);

  return {
    user: user.toSafeJSON(),
    token,
  };
}

/**
 * Authenticates a user by email + password.
 * Returns the exact same 401 message whether the email doesn't exist or the
 * password doesn't match, preventing attackers from probing registered emails.
 */
export async function loginUser({ email, password }) {
  const normalizedEmail = email.trim().toLowerCase();

  // `passwordHash` has `select: false` on the schema, so we opt in explicitly here.
  const user = await User.findOne({ email: normalizedEmail }).select('+passwordHash');

  if (!user || !user.passwordHash) {
    throw new ApiError(
      401,
      ERROR_CODES.INVALID_CREDENTIALS,
      'Invalid email or password',
    );
  }

  const isPasswordValid = await bcrypt.compare(password, user.passwordHash);
  if (!isPasswordValid) {
    throw new ApiError(
      401,
      ERROR_CODES.INVALID_CREDENTIALS,
      'Invalid email or password',
    );
  }

  const token = signAccessToken(user);

  return {
    user: user.toSafeJSON(),
    token,
  };
}

/**
 * Revokes the caller's active JWT so it cannot be reused after logout.
 */
export function logoutUser(authToken) {
  if (authToken?.jti && authToken?.exp) {
    revokeToken(authToken.jti, authToken.exp * 1000);
  }
}

/**
 * Updates editable profile & LLM preference fields for the signed-in user.
 */
export async function updateCurrentUser(userId, updates) {
  const allowedFields = {};
  if (updates.name !== undefined) allowedFields.name = updates.name.trim();
  if (updates.preferredLlmProvider !== undefined) {
    allowedFields.preferredLlmProvider = updates.preferredLlmProvider;
  }
  if (updates.preferredLlmModel !== undefined) {
    allowedFields.preferredLlmModel = updates.preferredLlmModel.trim();
  }

  const updated = await User.findByIdAndUpdate(
    userId,
    { $set: allowedFields },
    { returnDocument: 'after', runValidators: true },
  );

  if (!updated) {
    throw new ApiError(404, ERROR_CODES.NOT_FOUND, 'User not found');
  }

  return updated.toSafeJSON();
}
