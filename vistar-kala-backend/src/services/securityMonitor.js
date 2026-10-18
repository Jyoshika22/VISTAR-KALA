/**
 * securityMonitor.js
 * ------------------
 * Suspicious Activity Monitor (SAM) & Adaptive Threat Response Service (Phases 2 & 3).
 * Implements:
 *  - Anomaly detection, sliding-window risk scoring, and persistent audit logging.
 *  - Explainable attack-pattern correlation and actionable administrator recommendations.
 *  - In-memory temporary, reversible adaptive mitigation (protective request throttling).
 *  - Security intelligence profiling and dashboard aggregation.
 *  - Real-time administrator alerts via Socket.IO strictly to 'admin:security'.
 *
 * Core Paradigm: DETECT -> RECORD -> SCORE -> CORRELATE -> ALERT -> ADAPT
 * Non-destructive, reversible, and completely transparent to legitimate users.
 */

const crypto = require('crypto');
const { SecurityEvent } = require('../models');
const config = require('../config/securityConfig');

let io = null;

// In-memory sliding window store: actorKey -> array of { eventType, weight, timestamp, route }
const slidingEvents = new Map();

// In-memory bid rate tracker: actorKey -> array of timestamps
const bidHistory = new Map();

// In-memory active mitigations: actorKey -> { actorKey, level, delayMs, createdAt, expiresAt, expiresAtTimestamp, reason }
const activeMitigations = new Map();

// In-memory pointer to latest verified hash in the cryptographic audit chain
let lastRecordedHash = null;

const SEVERITY_RANK = { LOW: 0, MEDIUM: 1, HIGH: 2, CRITICAL: 3 };

/**
 * Computes deterministic SHA-256 hash linking an event to its predecessor
 */
function computeEventHash(previousHash, event) {
  const normalizedPrev = previousHash || 'GENESIS_HASH_00000000000000000000000000000000000000000000000000000000';
  const payload = [
    normalizedPrev,
    event.eventType || '',
    event.severity || 'LOW',
    event.ipAddress || '',
    event.userId || '',
    event.route || '',
    event.method || '',
    event.riskScore || 0,
    JSON.stringify(event.metadata || {}),
  ].join('|');
  return crypto.createHash('sha256').update(payload).digest('hex');
}

// Attach Socket.IO instance for real-time admin alert dispatching
function attachIO(ioInstance) {
  io = ioInstance;
}

/**
 * Derives a consistent actor key (prefers userId, falls back to IP address)
 */
function getActorKey(ipAddress, userId) {
  if (userId) return `user:${userId}`;
  return `ip:${ipAddress || 'unknown'}`;
}

/**
 * Deep recursive sanitization of metadata to ensure no secrets, passwords, tokens, or hashes are stored
 */
function sanitizeMetadata(metadata) {
  if (!metadata || typeof metadata !== 'object') return {};

  if (Array.isArray(metadata)) {
    return metadata.map((item) => (typeof item === 'object' && item !== null ? sanitizeMetadata(item) : item));
  }

  const sensitiveKeys = new Set([
    'password',
    'passwordhash',
    'password_hash',
    'token',
    'authtoken',
    'auth_token',
    'accesstoken',
    'access_token',
    'refreshtoken',
    'refresh_token',
    'jwt',
    'secret',
    'otp',
    'mockotp',
    'authorization',
    'cookie',
    'apikey',
    'api_key',
  ]);

  const sanitized = {};
  for (const [key, val] of Object.entries(metadata)) {
    const lowerKey = key.toLowerCase();
    const normalizedKey = lowerKey.replace(/[-_]/g, '');

    const isSensitive =
      sensitiveKeys.has(lowerKey) ||
      sensitiveKeys.has(normalizedKey) ||
      lowerKey.includes('password') ||
      lowerKey.includes('token') ||
      lowerKey.includes('secret') ||
      lowerKey.includes('otp');

    if (isSensitive) {
      sanitized[key] = '[REDACTED]';
    } else if (lowerKey.includes('phone') && typeof val === 'string' && val.length >= 8 && !val.includes('*')) {
      sanitized[key] = val.slice(0, 3) + '****' + val.slice(-2);
    } else if (typeof val === 'object' && val !== null) {
      sanitized[key] = sanitizeMetadata(val);
    } else {
      sanitized[key] = val;
    }
  }
  return sanitized;
}

/**
 * Evaluates current cumulative risk score for an actor in the sliding time window
 */
function getRiskScore(ipAddress, userId) {
  const actorKey = getActorKey(ipAddress, userId);
  const now = Date.now();
  const cutoff = now - config.SLIDING_WINDOW_MS;

  const events = slidingEvents.get(actorKey) || [];
  // Filter out expired events
  const activeEvents = events.filter((e) => e.timestamp >= cutoff);
  slidingEvents.set(actorKey, activeEvents);

  return activeEvents.reduce((total, e) => total + (e.weight || 0), 0);
}

/**
 * Maps a numerical risk score to an explainable severity tier.
 * Escalates severity without ever downgrading an already higher baseline or burst severity.
 */
function calculateSeverity(riskScore, baseSeverity = 'LOW') {
  let scoreSeverity = 'LOW';
  if (riskScore >= config.SEVERITY_TIERS.CRITICAL) scoreSeverity = 'CRITICAL';
  else if (riskScore >= config.SEVERITY_TIERS.HIGH) scoreSeverity = 'HIGH';
  else if (riskScore >= config.SEVERITY_TIERS.MEDIUM) scoreSeverity = 'MEDIUM';

  const baseRank = SEVERITY_RANK[baseSeverity] || 0;
  const scoreRank = SEVERITY_RANK[scoreSeverity] || 0;
  return scoreRank > baseRank ? scoreSeverity : baseSeverity;
}

/**
 * Explainable attack-pattern correlation logic (Phase 3)
 */
function correlateAttackPattern(events) {
  if (!events || events.length === 0) return null;

  const counts = {};
  for (const e of events) {
    counts[e.eventType] = (counts[e.eventType] || 0) + 1;
  }

  if ((counts.INJECTION_PROBE || 0) >= 1) {
    return {
      pattern: 'Active application-layer vulnerability scanning / injection probing detected.',
      dominantType: 'INJECTION_PROBE',
      confidence: 'HIGH',
    };
  }

  if ((counts.FAILED_LOGIN || 0) >= 3) {
    return {
      pattern: 'Possible brute-force credential stuffing activity detected.',
      dominantType: 'FAILED_LOGIN',
      confidence: (counts.FAILED_LOGIN >= 5 ? 'HIGH' : 'MEDIUM'),
    };
  }

  if (((counts.UNAUTHORIZED_ACCESS || 0) >= 1 && (counts.IDOR_ATTEMPT || 0) >= 1) || (counts.IDOR_ATTEMPT || 0) >= 2) {
    return {
      pattern: 'Possible authorization boundary and object-level probing (IDOR) detected.',
      dominantType: 'IDOR_ATTEMPT',
      confidence: 'HIGH',
    };
  }

  if ((counts.RATE_LIMIT_HIT || 0) >= 1 && (counts.UNAUTHORIZED_ACCESS || 0) >= 1) {
    return {
      pattern: 'Possible automated API probing and request flooding detected.',
      dominantType: 'RATE_LIMIT_HIT',
      confidence: 'MEDIUM',
    };
  }

  if ((counts.SUSPICIOUS_BID || 0) >= 2) {
    return {
      pattern: 'Possible rapid bidding automation or sniper bot activity detected.',
      dominantType: 'SUSPICIOUS_BID',
      confidence: 'HIGH',
    };
  }

  if ((counts.UNSAFE_UPLOAD || 0) >= 1) {
    return {
      pattern: 'Unsafe file upload probe or polyglot payload detected.',
      dominantType: 'UNSAFE_UPLOAD',
      confidence: 'HIGH',
    };
  }

  if ((counts.BID_INTEGRITY_VIOLATION || 0) >= 1) {
    return {
      pattern: 'Cryptographic bid integrity verification failure / database tampering detected.',
      dominantType: 'BID_INTEGRITY_VIOLATION',
      confidence: 'CRITICAL',
    };
  }

  if ((counts.SUSPICIOUS_ORDER || 0) >= 2) {
    return {
      pattern: 'Possible repeated order parameter manipulation or stock abuse detected.',
      dominantType: 'SUSPICIOUS_ORDER',
      confidence: 'HIGH',
    };
  }

  return null;
}

/**
 * Returns actionable administrator recommendation for a security event or profile (Phase 3)
 */
function getRecommendation(eventType, correlationPattern) {
  switch (eventType) {
    case 'INJECTION_PROBE':
      return 'Active injection payload detected. Verify whether client is utilizing automated fuzzing or scanner tools. Protective adaptive throttling has been engaged.';
    case 'UNSAFE_UPLOAD':
      return 'Rejected file with spoofed or invalid file signature. Inspect uploaded payload metadata and verify client source.';
    case 'BID_INTEGRITY_VIOLATION':
      return 'Bid record HMAC signature mismatch. Immediate database audit recommended: inspect bid records for unauthorized manual alterations.';
    case 'FAILED_LOGIN':
      return 'Review recent authentication activity for this actor. Verify phone number ownership before taking manual action.';
    case 'IDOR_ATTEMPT':
      return 'Review authorization failures and targeted resource IDs. Verify if client attempted unauthorized cross-tenant object access.';
    case 'RATE_LIMIT_HIT':
      return 'Review request burst and affected routes. Check if client is running unthrottled background scripts or scraping.';
    case 'SUSPICIOUS_BID':
      return 'Review bidding frequency and auction activity. Ensure fair bidding behavior.';
    case 'SUSPICIOUS_ORDER':
      return 'Review recent order manipulation attempts and inspect submitted payload parameters.';
    case 'ADAPTIVE_MITIGATION_APPLIED':
      return 'Temporary protective throttling is active for this actor. Review threat profile in Security Dashboard.';
    default:
      if (correlationPattern) {
        return 'Review correlated attack pattern telemetry in the Security Dashboard.';
      }
      return 'Review recent security telemetry for this actor.';
  }
}

/**
 * Emits real-time security alerts to authenticated administrators over Socket.IO (Phases 2 & 3)
 */
function emitSecurityAlert(eventData) {
  if (!io) return;

  const alertPayload = {
    eventType: eventData.eventType,
    severity: eventData.severity,
    riskScore: eventData.riskScore,
    actorType: eventData.actorType || (eventData.userId ? 'USER' : 'IP'),
    actorId: eventData.actorId || eventData.userId || null,
    ipAddress: eventData.ipAddress || 'unknown',
    route: eventData.route || 'N/A',
    method: eventData.method || 'N/A',
    timestamp: new Date().toISOString(),
    action: eventData.action || 'ALERT_ONLY',
    correlationPattern: eventData.correlationPattern || null,
    recommendedAction: eventData.recommendedAction || 'Review recent security telemetry.',
    metadata: eventData.metadata || {},
  };

  io.to('admin:security').emit('security_alert', alertPayload);
}

/**
 * Applies a temporary, non-destructive mitigation (request throttling delay) to an actor.
 * Never locks accounts, never revokes sessions, never blocks access permanently.
 */
function applyTemporaryMitigation(actorKey, level, reason, customDurationMs, context = {}) {
  if (!config.ADAPTIVE_RESPONSE || !config.ADAPTIVE_RESPONSE.ENABLED) return null;

  const now = Date.now();
  let delayMs = 0;
  let durationMs = config.ADAPTIVE_RESPONSE.HIGH_MITIGATION_DURATION_MS;

  if (level === 'CRITICAL') {
    delayMs = config.ADAPTIVE_RESPONSE.CRITICAL_DELAY_MS;
    durationMs = customDurationMs || config.ADAPTIVE_RESPONSE.CRITICAL_MITIGATION_DURATION_MS;
  } else if (level === 'HIGH') {
    delayMs = config.ADAPTIVE_RESPONSE.HIGH_DELAY_MS;
    durationMs = customDurationMs || config.ADAPTIVE_RESPONSE.HIGH_MITIGATION_DURATION_MS;
  } else if (level === 'MEDIUM') {
    delayMs = config.ADAPTIVE_RESPONSE.MEDIUM_DELAY_MS;
    durationMs = customDurationMs || config.ADAPTIVE_RESPONSE.HIGH_MITIGATION_DURATION_MS;
  } else {
    // LOW severity: No mitigation
    return null;
  }

  // If already mitigated at this or higher level with later expiration, preserve existing
  const existing = activeMitigations.get(actorKey);
  if (existing && existing.expiresAtTimestamp > now && (SEVERITY_RANK[existing.level] || 0) >= (SEVERITY_RANK[level] || 0)) {
    return existing;
  }

  const expiresAt = now + durationMs;
  const mitigationRecord = {
    actorKey,
    level,
    delayMs,
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(expiresAt).toISOString(),
    expiresAtTimestamp: expiresAt,
    reason: reason || `Automated ${level} adaptive throttle`,
  };

  activeMitigations.set(actorKey, mitigationRecord);

  // Parse actorKey into userId or ipAddress for audit logging
  let ipAddress = context.ipAddress || null;
  let userId = context.userId || null;
  if (!ipAddress && actorKey.startsWith('ip:')) ipAddress = actorKey.slice(3);
  if (!userId && actorKey.startsWith('user:')) userId = actorKey.slice(5);

  // Asynchronously record audit log of defensive action (never contains credentials)
  recordEvent({
    eventType: 'ADAPTIVE_MITIGATION_APPLIED',
    ipAddress,
    userId,
    customSeverity: level,
    route: context.route || '/adaptive-throttle',
    method: context.method || 'SYSTEM',
    metadata: {
      actorKey,
      mitigationLevel: level,
      delayMs,
      durationMs,
      expiresAt: mitigationRecord.expiresAt,
      reason: mitigationRecord.reason,
      action: 'TEMPORARY_THROTTLE',
    },
  }).catch(() => {});

  return mitigationRecord;
}

/**
 * Checks if an actor is currently undergoing active temporary mitigation.
 * Automatically checks expiration and logs expiration event when elapsed.
 */
function isTemporarilyMitigated(actorKey) {
  if (!actorKey) return null;
  const item = activeMitigations.get(actorKey);
  if (!item) return null;

  const now = Date.now();
  if (now > item.expiresAtTimestamp) {
    // Automatically expired
    activeMitigations.delete(actorKey);

    let ipAddress = null;
    let userId = null;
    if (actorKey.startsWith('ip:')) ipAddress = actorKey.slice(3);
    if (actorKey.startsWith('user:')) userId = actorKey.slice(5);

    recordEvent({
      eventType: 'ADAPTIVE_MITIGATION_EXPIRED',
      ipAddress,
      userId,
      customSeverity: 'LOW',
      metadata: {
        actorKey,
        previousLevel: item.level,
        reason: 'AUTOMATIC_TIMEOUT_EXPIRED',
      },
    }).catch(() => {});

    return null;
  }

  return item;
}

/**
 * Allows administrators to manually lift or clear a temporary mitigation.
 */
async function clearTemporaryMitigation(actorKey, clearedBy = 'admin') {
  if (!actorKey) return false;
  const item = activeMitigations.get(actorKey);
  if (!item) return false;

  activeMitigations.delete(actorKey);

  let ipAddress = null;
  let userId = null;
  if (actorKey.startsWith('ip:')) ipAddress = actorKey.slice(3);
  if (actorKey.startsWith('user:')) userId = actorKey.slice(5);

  await recordEvent({
    eventType: 'ADAPTIVE_MITIGATION_EXPIRED',
    ipAddress,
    userId,
    customSeverity: 'LOW',
    metadata: {
      actorKey,
      clearedBy,
      previousLevel: item.level,
      reason: 'MANUAL_ADMIN_CLEAR',
    },
  });

  return true;
}

/**
 * Returns all active (non-expired) mitigations with time remaining.
 */
function getActiveMitigations() {
  const now = Date.now();
  const list = [];
  for (const [key, item] of activeMitigations.entries()) {
    if (now > item.expiresAtTimestamp) {
      activeMitigations.delete(key);
    } else {
      list.push({
        actorKey: item.actorKey,
        level: item.level,
        delayMs: item.delayMs,
        createdAt: item.createdAt,
        expiresAt: item.expiresAt,
        remainingSeconds: Math.max(0, Math.round((item.expiresAtTimestamp - now) / 1000)),
        reason: item.reason,
      });
    }
  }
  return list;
}

/**
 * Records a security event, updates risk score, logs to database, applies adaptive mitigation, and triggers alerts if required
 */
async function recordEvent({
  eventType,
  ipAddress,
  userAgent,
  userId,
  route,
  method,
  metadata = {},
  customSeverity,
}) {
  try {
    const actorKey = getActorKey(ipAddress, userId);
    const now = Date.now();
    const cutoff = now - config.SLIDING_WINDOW_MS;

    const weight = config.RISK_WEIGHTS[eventType] || 10;

    // Retrieve active sliding events for this actor
    const existing = slidingEvents.get(actorKey) || [];
    const active = existing.filter((e) => e.timestamp >= cutoff);

    active.push({ eventType, weight, timestamp: now, route: route || null });
    slidingEvents.set(actorKey, active);

    // Calculate current cumulative risk score
    const currentScore = active.reduce((acc, e) => acc + (e.weight || 0), 0);

    // Determine baseline severity based on event type & burst counts
    let severity = customSeverity || 'LOW';

    if (eventType === 'FAILED_LOGIN') {
      const failedCount = active.filter((e) => e.eventType === 'FAILED_LOGIN').length;
      if (failedCount >= config.FAILED_LOGIN_HIGH_THRESHOLD) {
        severity = 'HIGH';
      } else if (failedCount >= config.FAILED_LOGIN_BURST_THRESHOLD) {
        severity = 'MEDIUM';
      }
    } else if (eventType === 'UNAUTHORIZED_ACCESS' || eventType === 'IDOR_ATTEMPT') {
      const probingCount = active.filter(
        (e) => e.eventType === 'UNAUTHORIZED_ACCESS' || e.eventType === 'IDOR_ATTEMPT',
      ).length;
      if (probingCount >= config.UNAUTHORIZED_PROBING_THRESHOLD) {
        severity = probingCount >= 6 ? 'CRITICAL' : 'HIGH';
      } else if (eventType === 'IDOR_ATTEMPT') {
        severity = 'MEDIUM';
      }
    } else if (eventType === 'RATE_LIMIT_HIT') {
      const rateLimitCount = active.filter((e) => e.eventType === 'RATE_LIMIT_HIT').length;
      if (rateLimitCount >= 5) {
        severity = 'CRITICAL';
      } else if (rateLimitCount >= 3) {
        severity = 'HIGH';
      } else {
        severity = 'MEDIUM';
      }
    } else if (eventType === 'SUSPICIOUS_ORDER') {
      const orderCount = active.filter((e) => e.eventType === 'SUSPICIOUS_ORDER').length;
      if (orderCount >= 5) {
        severity = 'CRITICAL';
      } else if (orderCount >= 3) {
        severity = 'HIGH';
      } else {
        severity = 'MEDIUM';
      }
    } else if (eventType === 'INJECTION_PROBE') {
      const probeCount = active.filter((e) => e.eventType === 'INJECTION_PROBE').length;
      severity = probeCount >= 2 ? 'CRITICAL' : 'HIGH';
    }

    // Escalate severity if cumulative risk score exceeds severity thresholds
    severity = calculateSeverity(currentScore, severity);

    const safeMeta = sanitizeMetadata(metadata);

    // Phase 4: Cryptographic Tamper-Evident Hash Chain
    if (!lastRecordedHash) {
      try {
        const latestFromDb = await SecurityEvent.findOne({
          where: { recordHash: { [require('sequelize').Op.ne]: null } },
          order: [['createdAt', 'DESC']],
        });
        lastRecordedHash = latestFromDb?.recordHash || 'GENESIS_HASH_00000000000000000000000000000000000000000000000000000000';
      } catch (_dbErr) {
        lastRecordedHash = 'GENESIS_HASH_00000000000000000000000000000000000000000000000000000000';
      }
    }

    const previousHash = lastRecordedHash;
    const recordHash = computeEventHash(previousHash, {
      eventType,
      severity,
      ipAddress,
      userId,
      route,
      method,
      riskScore: currentScore,
      metadata: safeMeta,
    });
    lastRecordedHash = recordHash;

    // Asynchronously persist immutable audit log in database
    const savedEvent = await SecurityEvent.create({
      eventType,
      severity,
      ipAddress: ipAddress || null,
      userAgent: userAgent || null,
      userId: userId || null,
      route: route || null,
      method: method || null,
      riskScore: currentScore,
      metadata: safeMeta,
      previousHash,
      recordHash,
    });

    // Phase 3: Adaptive Threat Response - trigger temporary mitigation for HIGH / CRITICAL actors
    const isMitigationEvent = eventType === 'ADAPTIVE_MITIGATION_APPLIED' || eventType === 'ADAPTIVE_MITIGATION_EXPIRED';
    let isMitigated = false;
    if (!isMitigationEvent && (severity === 'HIGH' || severity === 'CRITICAL')) {
      const applied = applyTemporaryMitigation(
        actorKey,
        severity,
        `Automated ${severity} adaptive throttle on ${eventType} (riskScore: ${currentScore})`,
        null,
        { ipAddress, userId, route, method }
      );
      if (applied) isMitigated = true;
    }

    // Check if event qualifies for real-time admin alert
    if (config.ALERT_SEVERITIES.has(severity)) {
      const correlation = correlateAttackPattern(active);
      const recommendation = getRecommendation(eventType, correlation?.pattern);

      emitSecurityAlert({
        eventType,
        severity,
        riskScore: currentScore,
        actorType: userId ? 'USER' : 'IP',
        actorId: userId || null,
        ipAddress,
        route,
        method,
        action: isMitigated ? 'ALERT_AND_THROTTLE' : 'ALERT_ONLY',
        correlationPattern: correlation?.pattern || null,
        recommendedAction: recommendation,
        metadata: safeMeta,
      });
    }

    return savedEvent;
  } catch (err) {
    // Failure in monitoring must never crash core application workflows
    // eslint-disable-next-line no-console
    console.error('[SAM] Error recording security event:', err.message);
    return null;
  }
}

/**
 * Monitors bidding frequency to detect rapid automated / anomalous bid bursts
 */
function checkBiddingFrequency(bidderId, auctionId, req) {
  const actorKey = `bidder:${bidderId}`;
  const now = Date.now();
  const cutoff = now - config.BID_WINDOW_MS;

  const history = (bidHistory.get(actorKey) || []).filter((t) => t >= cutoff);
  history.push(now);
  bidHistory.set(actorKey, history);

  if (history.length > config.MAX_BIDS_PER_WINDOW) {
    const isHighBurst = history.length >= config.MAX_BIDS_PER_WINDOW * 2;
    recordEvent({
      eventType: 'SUSPICIOUS_BID',
      ipAddress: req.ip || req.connection?.remoteAddress,
      userAgent: req.headers['user-agent'],
      userId: bidderId,
      route: req.originalUrl || req.url,
      method: req.method,
      customSeverity: isHighBurst ? 'HIGH' : 'MEDIUM',
      metadata: {
        auctionId,
        bidsInWindow: history.length,
        windowMs: config.BID_WINDOW_MS,
        threshold: config.MAX_BIDS_PER_WINDOW,
      },
    });
  }
}

/**
 * Generates an explainable risk profile for an actor within the sliding window (Phase 3)
 */
function getActorRiskProfile(actorKey) {
  if (!actorKey) return null;

  const now = Date.now();
  const cutoff = now - config.SLIDING_WINDOW_MS;
  const events = (slidingEvents.get(actorKey) || []).filter((e) => e.timestamp >= cutoff);

  const riskScore = events.reduce((acc, e) => acc + (e.weight || 0), 0);
  const severity = calculateSeverity(riskScore);

  const eventTypeBreakdown = {};
  const severityBreakdown = { LOW: 0, MEDIUM: 0, HIGH: 0, CRITICAL: 0 };
  const routeCounts = {};
  let earliest = null;
  let latest = null;
  let highAndCriticalCount = 0;

  for (const e of events) {
    eventTypeBreakdown[e.eventType] = (eventTypeBreakdown[e.eventType] || 0) + 1;
    const s = e.severity || 'LOW';
    severityBreakdown[s] = (severityBreakdown[s] || 0) + 1;

    if (e.route) {
      routeCounts[e.route] = (routeCounts[e.route] || 0) + 1;
    }
    if (!earliest || e.timestamp < earliest) earliest = e.timestamp;
    if (!latest || e.timestamp > latest) latest = e.timestamp;
    if (s === 'HIGH' || s === 'CRITICAL' || e.weight >= 20) {
      highAndCriticalCount++;
    }
  }

  const topAffectedRoutes = Object.entries(routeCounts)
    .map(([route, count]) => ({ route, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  const correlation = correlateAttackPattern(events);
  const primaryType = correlation?.dominantType || (events[events.length - 1]?.eventType) || 'UNAUTHORIZED_ACCESS';
  const recommendation = getRecommendation(primaryType, correlation?.pattern);

  const mitigation = isTemporarilyMitigated(actorKey);

  return {
    actorKey,
    actorType: actorKey.startsWith('user:') ? 'USER' : 'IP',
    actorId: actorKey.startsWith('user:') ? actorKey.slice(5) : null,
    riskScore,
    severity,
    activeEventsCount: events.length,
    eventTypeBreakdown,
    severityBreakdown,
    firstSeen: earliest ? new Date(earliest).toISOString() : null,
    mostRecent: latest ? new Date(latest).toISOString() : null,
    highAndCriticalCount,
    topAffectedRoutes,
    correlationPattern: correlation?.pattern || null,
    recommendedAction: recommendation,
    isMitigated: !!mitigation,
    activeMitigation: mitigation || null,
  };
}

/**
 * Assembles comprehensive security dashboard intelligence data (Phase 3)
 */
async function getSecurityDashboardData() {
  const totalEvents = await SecurityEvent.count();

  const [lowCount, mediumCount, highCount, criticalCount] = await Promise.all([
    SecurityEvent.count({ where: { severity: 'LOW' } }),
    SecurityEvent.count({ where: { severity: 'MEDIUM' } }),
    SecurityEvent.count({ where: { severity: 'HIGH' } }),
    SecurityEvent.count({ where: { severity: 'CRITICAL' } }),
  ]);

  // Recent HIGH & CRITICAL alerts (safe metadata only)
  const recentAlertRecords = await SecurityEvent.findAll({
    where: { severity: ['HIGH', 'CRITICAL'] },
    limit: 15,
    order: [['createdAt', 'DESC']],
    include: [{ model: SecurityEvent.sequelize.models.User, as: 'user', attributes: ['id', 'name', 'phone', 'role'] }],
  });

  const recentAlerts = recentAlertRecords.map((r) => {
    const json = r.toJSON();
    const correlation = correlateAttackPattern([{ eventType: json.eventType }]);
    json.recommendedAction = getRecommendation(json.eventType, correlation?.pattern);
    return json;
  });

  // Top event types in the database
  const allEventsForStats = await SecurityEvent.findAll({
    attributes: ['eventType', 'route'],
    limit: 500,
    order: [['createdAt', 'DESC']],
  });

  const eventTypeMap = {};
  const routeMap = {};
  for (const ev of allEventsForStats) {
    eventTypeMap[ev.eventType] = (eventTypeMap[ev.eventType] || 0) + 1;
    if (ev.route) {
      routeMap[ev.route] = (routeMap[ev.route] || 0) + 1;
    }
  }

  const topEventTypes = Object.entries(eventTypeMap)
    .map(([eventType, count]) => ({ eventType, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);

  const topRoutes = Object.entries(routeMap)
    .map(([route, count]) => ({ route, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);

  // Active Threats: actors with riskScore >= 30 in the sliding window
  const activeThreats = [];
  const now = Date.now();
  const cutoff = now - config.SLIDING_WINDOW_MS;

  for (const [actorKey, list] of slidingEvents.entries()) {
    const active = list.filter((e) => e.timestamp >= cutoff);
    const score = active.reduce((acc, e) => acc + (e.weight || 0), 0);
    if (score >= 30) {
      activeThreats.push(getActorRiskProfile(actorKey));
    }
  }
  activeThreats.sort((a, b) => b.riskScore - a.riskScore);

  // Suspicious actors: all actors with events in window
  const suspiciousActors = [];
  for (const [actorKey, list] of slidingEvents.entries()) {
    const active = list.filter((e) => e.timestamp >= cutoff);
    if (active.length > 0) {
      const score = active.reduce((acc, e) => acc + (e.weight || 0), 0);
      suspiciousActors.push({
        actorKey,
        actorType: actorKey.startsWith('user:') ? 'USER' : 'IP',
        actorId: actorKey.startsWith('user:') ? actorKey.slice(5) : null,
        riskScore: score,
        severity: calculateSeverity(score),
        activeEvents: active.length,
        isMitigated: !!isTemporarilyMitigated(actorKey),
      });
    }
  }
  suspiciousActors.sort((a, b) => b.riskScore - a.riskScore);

  const activeMitigationsList = getActiveMitigations();

  return {
    summary: {
      totalEvents,
      low: lowCount,
      medium: mediumCount,
      high: highCount,
      critical: criticalCount,
    },
    activeThreats,
    recentAlerts,
    topEventTypes,
    topRoutes,
    suspiciousActors: suspiciousActors.slice(0, 10),
    activeMitigations: activeMitigationsList,
  };
}

/**
 * Cleans up expired entries periodically to keep in-memory footprint bounded
 */
setInterval(() => {
  const now = Date.now();
  const eventCutoff = now - config.SLIDING_WINDOW_MS;
  for (const [key, list] of slidingEvents.entries()) {
    const filtered = list.filter((e) => e.timestamp >= eventCutoff);
    if (filtered.length === 0) slidingEvents.delete(key);
    else slidingEvents.set(key, filtered);
  }

  const bidCutoff = now - config.BID_WINDOW_MS;
  for (const [key, list] of bidHistory.entries()) {
    const filtered = list.filter((t) => t >= bidCutoff);
    if (filtered.length === 0) bidHistory.delete(key);
    else bidHistory.set(key, filtered);
  }

  for (const [key, item] of activeMitigations.entries()) {
    if (now > item.expiresAtTimestamp) {
      activeMitigations.delete(key);
    }
  }
}, 5 * 60 * 1000).unref();

/**
 * Returns aggregated in-memory metrics for administrator security dashboard
 */
function getSecuritySummaryStats() {
  const now = Date.now();
  const cutoff = now - config.SLIDING_WINDOW_MS;
  let totalActiveTrackedEvents = 0;

  for (const list of slidingEvents.values()) {
    totalActiveTrackedEvents += list.filter((e) => e.timestamp >= cutoff).length;
  }

  return {
    slidingWindowMinutes: Math.round(config.SLIDING_WINDOW_MS / 60000),
    activeActorsTracked: slidingEvents.size,
    activeEventsInWindow: totalActiveTrackedEvents,
    bidHistoryActors: bidHistory.size,
    activeMitigationsCount: activeMitigations.size,
  };
}

/**
 * Test utility: resets in-memory sliding windows, mitigations, and hash pointer
 */
function resetSlidingWindowForTesting() {
  slidingEvents.clear();
  bidHistory.clear();
  activeMitigations.clear();
  lastRecordedHash = null;
}

/**
 * Verifies cryptographic integrity of the entire SecurityEvent audit chain (Phase 4).
 * Returns verification state and identifies any records that have been altered, reordered, or deleted.
 */
async function verifyLogIntegrity() {
  const events = await SecurityEvent.findAll({
    order: [['createdAt', 'ASC']],
  });

  if (!events || events.length === 0) {
    return {
      verified: true,
      chainValid: true,
      totalEvents: 0,
      verifiedEvents: 0,
      tamperedEvents: [],
      message: 'No security events found to verify.',
    };
  }

  let expectedPrevHash = 'GENESIS_HASH_00000000000000000000000000000000000000000000000000000000';
  const tamperedEvents = [];
  let verifiedCount = 0;

  for (const event of events) {
    // If event was recorded before hash-chaining was introduced (recordHash is null), skip gracefully
    if (!event.recordHash) {
      continue;
    }

    const prevMatches = event.previousHash === expectedPrevHash;

    const recalculatedHash = computeEventHash(event.previousHash, {
      eventType: event.eventType,
      severity: event.severity,
      ipAddress: event.ipAddress,
      userId: event.userId,
      route: event.route,
      method: event.method,
      riskScore: event.riskScore,
      metadata: event.metadata,
    });

    const hashValid = recalculatedHash === event.recordHash;

    if (!prevMatches || !hashValid) {
      tamperedEvents.push({
        eventId: event.id,
        eventType: event.eventType,
        createdAt: event.createdAt,
        storedRecordHash: event.recordHash,
        recalculatedHash,
        storedPreviousHash: event.previousHash,
        expectedPreviousHash: expectedPrevHash,
        reason: !prevMatches ? 'PREVIOUS_HASH_CHAIN_BROKEN' : 'CONTENT_INTEGRITY_TAMPERED',
      });
    } else {
      verifiedCount++;
    }

    expectedPrevHash = event.recordHash;
  }

  const isChainValid = tamperedEvents.length === 0;

  return {
    verified: isChainValid,
    chainValid: isChainValid,
    totalEvents: events.length,
    verifiedEvents: verifiedCount,
    tamperedEvents,
    message: isChainValid
      ? `Cryptographic audit integrity verified: all ${verifiedCount} hashed records are mathematically intact and untampered.`
      : `Audit trail integrity failure: detected ${tamperedEvents.length} tampered or broken event records.`,
  };
}

module.exports = {
  attachIO,
  recordEvent,
  getRiskScore,
  calculateSeverity,
  checkBiddingFrequency,
  sanitizeMetadata,
  emitSecurityAlert,
  getSecuritySummaryStats,
  resetSlidingWindowForTesting,
  applyTemporaryMitigation,
  isTemporarilyMitigated,
  clearTemporaryMitigation,
  getActiveMitigations,
  correlateAttackPattern,
  getRecommendation,
  getActorRiskProfile,
  getSecurityDashboardData,
  computeEventHash,
  verifyLogIntegrity,
};
