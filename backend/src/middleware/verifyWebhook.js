import crypto from 'node:crypto';
import { config } from '../config/config.js';
import { ERROR_CODES } from '../utils/constants.js';

/**
 * GitHub Webhook Signature Verification Middleware
 *
 * Validates `X-Hub-Signature-256` using HMAC-SHA256 over the exact unparsed
 * raw request body bytes (`req.rawBody`) captured before JSON parsing, using
 * constant-time `crypto.timingSafeEqual` to prevent timing side-channel leaks.
 */
export function verifyGitHubSignature(req, res, next) {
  const signature = req.get('X-Hub-Signature-256');
  const secret = process.env.GITHUB_WEBHOOK_SECRET || config.github.webhookSecret;

  if (!signature || !secret || !req.rawBody) {
    return res.status(401).json({
      success: false,
      error: {
        code: ERROR_CODES.UNAUTHORIZED,
        message: 'Missing GitHub webhook signature or webhook secret configuration',
        details: [],
      },
    });
  }

  const expected = `sha256=${crypto
    .createHmac('sha256', secret)
    .update(req.rawBody)
    .digest('hex')}`;

  const signatureBuffer = Buffer.from(signature, 'utf8');
  const expectedBuffer = Buffer.from(expected, 'utf8');

  if (
    signatureBuffer.length !== expectedBuffer.length ||
    !crypto.timingSafeEqual(signatureBuffer, expectedBuffer)
  ) {
    return res.status(401).json({
      success: false,
      error: {
        code: ERROR_CODES.UNAUTHORIZED,
        message: 'Invalid GitHub webhook signature',
        details: [],
      },
    });
  }

  return next();
}
