/**
 * Lightweight JWT Revocation Denylist
 *
 * Because JWTs are stateless, logging out before natural token expiration requires
 * remembering the token's unique `jti` (JWT ID) until its `exp` timestamp passes.
 *
 * Phase 2 uses an in-memory Map with automatic expiration cleanup.
 * Phase 4 upgrades this module to store `revoked:<jti>` in Redis with TTL so multiple
 * backend workers share one revocation list.
 */

const revokedTokens = new Map();

/**
 * Marks a token `jti` as revoked until `expiresAtMs` (milliseconds since epoch).
 */
export function revokeToken(jti, expiresAtMs) {
  if (!jti) return;
  revokedTokens.set(jti, expiresAtMs);
}

/**
 * Returns `true` if `jti` has been revoked and has not yet expired.
 */
export function isTokenRevoked(jti) {
  if (!jti) return false;

  const expiresAtMs = revokedTokens.get(jti);
  if (!expiresAtMs) return false;

  if (Date.now() > expiresAtMs) {
    revokedTokens.delete(jti);
    return false;
  }

  return true;
}

/**
 * Clears revoked entries (helpful between automated test runs).
 */
export function clearRevokedTokens() {
  revokedTokens.clear();
}
