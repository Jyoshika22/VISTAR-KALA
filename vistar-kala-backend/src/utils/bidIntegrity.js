/**
 * bidIntegrity.js
 * ---------------
 * Cryptographic HMAC-SHA256 Bid Integrity Verification.
 * 
 * Provides:
 *  - Deterministic canonical representation of a bid record (id, auctionId, bidderId, amount).
 *  - Server-held secret HMAC generation on bid placement.
 *  - Constant-time verification to detect database-level tampering or unauthorized modifications.
 * 
 * Note on threat model:
 * An HMAC guarantees authenticity and tamper-detection against external attackers, API parameter
 * tampering, and unauthorized direct SQL modifications by parties without access to the server-held secret.
 * It does NOT prevent a database administrator or attacker who possesses the server's signing key from
 * recalculating signatures to rewrite history.
 */

const crypto = require('crypto');

const BID_INTEGRITY_SECRET =
  process.env.BID_INTEGRITY_SECRET || process.env.JWT_SECRET || 'vistar_kala_bid_integrity_server_secret_2026';

/**
 * Returns a deterministic canonical string representation of a bid
 */
function canonicalizeBid(bid) {
  const id = String(bid.id || '').trim();
  const auctionId = String(bid.auctionId || '').trim();
  const bidderId = String(bid.bidderId || '').trim();
  const amount = Number(bid.amount || 0).toFixed(2);
  return `${id}|${auctionId}|${bidderId}|${amount}`;
}

/**
 * Computes HMAC-SHA256 signature for a bid
 */
function computeBidHmac(bid) {
  const canonical = canonicalizeBid(bid);
  return crypto.createHmac('sha256', BID_INTEGRITY_SECRET).update(canonical).digest('hex');
}

/**
 * Verifies whether a bid's integrityHash matches its canonical representation
 */
function verifyBidIntegrity(bid) {
  if (!bid || !bid.integrityHash) {
    return { verified: false, reason: 'MISSING_INTEGRITY_HASH' };
  }

  const expectedHash = computeBidHmac(bid);

  try {
    const storedBuf = Buffer.from(bid.integrityHash, 'hex');
    const expectedBuf = Buffer.from(expectedHash, 'hex');

    if (storedBuf.length !== expectedBuf.length) {
      return { verified: false, reason: 'INTEGRITY_HASH_LENGTH_MISMATCH' };
    }

    const isValid = crypto.timingSafeEqual(storedBuf, expectedBuf);
    return {
      verified: isValid,
      reason: isValid ? 'VALID' : 'CONTENT_INTEGRITY_TAMPERED',
    };
  } catch (err) {
    return { verified: false, reason: 'HASH_COMPARISON_ERROR' };
  }
}

module.exports = {
  canonicalizeBid,
  computeBidHmac,
  verifyBidIntegrity,
};
