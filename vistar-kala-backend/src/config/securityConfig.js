/**
 * securityConfig.js
 * -----------------
 * Centralized configuration for the Suspicious Activity Monitor (SAM).
 * Provides configurable thresholds, sliding window parameters, and risk weights.
 * Overridable via environment variables.
 */

module.exports = {
  // Sliding time window for risk score evaluation (default: 15 minutes)
  SLIDING_WINDOW_MS: parseInt(process.env.SAM_SLIDING_WINDOW_MS || `${15 * 60 * 1000}`, 10),

  // Authentication threshold controls
  FAILED_LOGIN_BURST_THRESHOLD: parseInt(process.env.SAM_FAILED_LOGIN_BURST_THRESHOLD || '4', 10),
  FAILED_LOGIN_HIGH_THRESHOLD: parseInt(process.env.SAM_FAILED_LOGIN_HIGH_THRESHOLD || '6', 10),

  // Unauthorized (401/403) probing threshold within sliding window
  UNAUTHORIZED_PROBING_THRESHOLD: parseInt(process.env.SAM_UNAUTHORIZED_PROBING_THRESHOLD || '3', 10),

  // Auction bidding frequency threshold (e.g. max bids allowed within window)
  BID_WINDOW_MS: parseInt(process.env.SAM_BID_WINDOW_MS || '10000', 10), // 10 seconds
  MAX_BIDS_PER_WINDOW: parseInt(process.env.SAM_MAX_BIDS_PER_WINDOW || '3', 10),

  // Explainable Risk Score weights assigned per event
  RISK_WEIGHTS: {
    FAILED_LOGIN: 20,
    UNAUTHORIZED_ACCESS: 15,
    IDOR_ATTEMPT: 25,
    RATE_LIMIT_HIT: 20,
    SUSPICIOUS_BID: 20,
    SUSPICIOUS_ORDER: 15,
    INJECTION_PROBE: 30,
    UNSAFE_UPLOAD: 25,
    BID_INTEGRITY_VIOLATION: 35,
    ADAPTIVE_MITIGATION_APPLIED: 0,
    ADAPTIVE_MITIGATION_EXPIRED: 0,
  },

  // Cumulative risk score tiers for determining severity level
  SEVERITY_TIERS: {
    CRITICAL: 90,
    HIGH: 60,
    MEDIUM: 30,
    LOW: 0,
  },

  // Severities that trigger real-time Socket.IO alerts to admin:security
  ALERT_SEVERITIES: new Set(['HIGH', 'CRITICAL']),

  // Rate limiting configurations (centralized to avoid magic numbers)
  RATE_LIMIT: {
    API_WINDOW_MS: parseInt(process.env.RATE_LIMIT_API_WINDOW_MS || `${15 * 60 * 1000}`, 10),
    API_MAX: parseInt(process.env.RATE_LIMIT_API_MAX || '500', 10),
    AUTH_WINDOW_MS: parseInt(process.env.RATE_LIMIT_AUTH_WINDOW_MS || `${15 * 60 * 1000}`, 10),
    AUTH_MAX: parseInt(process.env.RATE_LIMIT_AUTH_MAX || '30', 10),
  },

  // Adaptive Threat Response Configuration (Phase 3)
  ADAPTIVE_RESPONSE: {
    ENABLED: process.env.SAM_ADAPTIVE_RESPONSE_ENABLED !== 'false',
    MEDIUM_DELAY_MS: parseInt(process.env.SAM_MEDIUM_DELAY_MS || '0', 10), // 0ms (telemetry only, no delay)
    HIGH_DELAY_MS: parseInt(process.env.SAM_HIGH_DELAY_MS || '1500', 10), // 1.5s delay
    CRITICAL_DELAY_MS: parseInt(process.env.SAM_CRITICAL_DELAY_MS || '3000', 10), // 3.0s delay
    HIGH_MITIGATION_DURATION_MS: parseInt(process.env.SAM_HIGH_MITIGATION_DURATION_MS || `${5 * 60 * 1000}`, 10), // 5 minutes
    CRITICAL_MITIGATION_DURATION_MS: parseInt(process.env.SAM_CRITICAL_MITIGATION_DURATION_MS || `${15 * 60 * 1000}`, 10), // 15 minutes
    HIGH_THRESHOLD: 60,
    CRITICAL_THRESHOLD: 90,
  },
};

