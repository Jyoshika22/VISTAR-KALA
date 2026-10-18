const jwt = require('jsonwebtoken');
const { revokeToken, isTokenRevoked, clearBlacklistForTesting } = require('./tokenBlacklist');

const DEFAULT_DEV_SECRET = 'dev_secret_change_me';
const SECRET = process.env.JWT_SECRET || DEFAULT_DEV_SECRET;
const EXPIRES_IN = process.env.JWT_EXPIRES_IN || '24h';

if (process.env.NODE_ENV === 'production') {
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET === DEFAULT_DEV_SECRET || process.env.JWT_SECRET.length < 32) {
    throw new Error('FATAL SECURITY ERROR: JWT_SECRET must be configured with at least 32 characters in production');
  }
} else if (SECRET === DEFAULT_DEV_SECRET) {
  // eslint-disable-next-line no-console
  console.warn('[SECURITY WARNING] Running with default development JWT_SECRET. Set JWT_SECRET in .env for production.');
}

function signToken(payload) {
  return jwt.sign(payload, SECRET, { expiresIn: EXPIRES_IN });
}

function verifyToken(token) {
  return jwt.verify(token, SECRET);
}

module.exports = {
  signToken,
  verifyToken,
  revokeToken,
  isTokenRevoked,
  clearBlacklistForTesting,
};
