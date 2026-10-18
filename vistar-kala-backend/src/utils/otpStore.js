const crypto = require('crypto');

// In-memory OTP store: phone -> { code, expiresAt, attempts }
const store = new Map();
// Request rate tracking: phone -> array of request timestamps
const requestTimestamps = new Map();

const EXPIRY_MINUTES = parseInt(process.env.OTP_EXPIRY_MINUTES || '5', 10);
const MAX_ATTEMPTS = 5;
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000; // 10 minutes
const MAX_REQUESTS_PER_WINDOW = 3;

function generateOtp(phone) {
  const now = Date.now();
  // Rate-limit check per phone number
  const timestamps = (requestTimestamps.get(phone) || []).filter((t) => t >= now - RATE_LIMIT_WINDOW_MS);
  if (timestamps.length >= MAX_REQUESTS_PER_WINDOW) {
    const retryAfterSec = Math.ceil((timestamps[0] + RATE_LIMIT_WINDOW_MS - now) / 1000);
    return { error: 'RATE_LIMIT_EXCEEDED', message: `Too many OTP requests. Please try again in ${retryAfterSec} seconds.` };
  }

  // Cryptographically random 6-digit OTP
  let code;
  if (process.env.NODE_ENV !== 'production' && process.env.MOCK_OTP) {
    code = process.env.MOCK_OTP;
  } else {
    code = crypto.randomInt(100000, 1000000).toString();
  }

  const expiresAt = now + EXPIRY_MINUTES * 60 * 1000;
  store.set(phone, { code, expiresAt, attempts: 0 });

  timestamps.push(now);
  requestTimestamps.set(phone, timestamps);

  // In production this logs to SMS service / masked log
  const maskedPhone = phone.slice(0, 3) + '****' + phone.slice(-2);
  // eslint-disable-next-line no-console
  console.log(`[SMS Gateway] Dispatched OTP to ${maskedPhone} (valid for ${EXPIRY_MINUTES}m)`);
  return { code, expiresAt };
}

function verifyOtp(phone, code) {
  const entry = store.get(phone);
  if (!entry) return { valid: false, reason: 'No OTP requested for this number' };

  if (Date.now() > entry.expiresAt) {
    store.delete(phone);
    return { valid: false, reason: 'OTP expired' };
  }

  entry.attempts += 1;
  if (entry.attempts > MAX_ATTEMPTS) {
    store.delete(phone);
    return { valid: false, reason: 'Maximum OTP verification attempts exceeded. Please request a new OTP.' };
  }

  if (entry.code !== String(code).trim()) {
    return { valid: false, reason: 'Incorrect OTP', remainingAttempts: MAX_ATTEMPTS - entry.attempts };
  }

  // Successfully verified - single use
  store.delete(phone);
  return { valid: true };
}

function clearOtpForTesting() {
  store.clear();
  requestTimestamps.clear();
}

module.exports = { generateOtp, verifyOtp, clearOtpForTesting };
