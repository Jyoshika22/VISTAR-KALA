/**
 * tokenBlacklist.js
 * -----------------
 * In-memory store for revoked JWT tokens (logout / administrative revocation).
 * Tokens are held until their natural expiry time, after which they are pruned.
 */

const crypto = require('crypto');

// Map of tokenHash -> expiresAtTimestamp
const revokedTokens = new Map();

function hashToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

/**
 * Revokes a JWT token until its expiration time
 * @param {string} token - The raw Bearer token
 * @param {number} [expiresAt] - Epoch timestamp (ms) when token expires. Defaults to 24h.
 */
function revokeToken(token, expiresAt) {
  if (!token) return;
  const hash = hashToken(token);
  const expiry = expiresAt || Date.now() + 24 * 60 * 60 * 1000;
  revokedTokens.set(hash, expiry);
}

/**
 * Checks whether a token has been revoked
 * @param {string} token - The raw Bearer token
 * @returns {boolean}
 */
function isTokenRevoked(token) {
  if (!token) return false;
  const hash = hashToken(token);
  const expiry = revokedTokens.get(hash);
  if (!expiry) return false;

  if (Date.now() > expiry) {
    revokedTokens.delete(hash);
    return false;
  }
  return true;
}

/**
 * Periodically prunes expired tokens from the revocation map
 */
function pruneExpiredTokens() {
  const now = Date.now();
  for (const [hash, expiry] of revokedTokens.entries()) {
    if (now > expiry) {
      revokedTokens.delete(hash);
    }
  }
}

// Prune once per hour
setInterval(pruneExpiredTokens, 60 * 60 * 1000).unref();

function clearBlacklistForTesting() {
  revokedTokens.clear();
}

module.exports = {
  revokeToken,
  isTokenRevoked,
  pruneExpiredTokens,
  clearBlacklistForTesting,
};
