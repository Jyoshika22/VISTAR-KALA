/**
 * securityMonitor.js
 * ------------------
 * Express middleware for the Suspicious Activity Monitor (SAM) & Adaptive Threat Response.
 *  - Intercepts requests for Dual-Key active temporary mitigation (User ID + IP).
 *  - Proactively scans for application-layer injection probes (SQLi / XSS / Traversal).
 *  - Passively monitors response status codes (401, 403, 429) on the response finish event.
 *  - Non-blocking, completely non-destructive, and transparent to legitimate traffic.
 */

const { recordEvent, isTemporarilyMitigated } = require('../services/securityMonitor');
const { verifyToken } = require('../utils/jwt');

// WAF-style heuristics for detecting malicious scanner and injection payloads
const INJECTION_PATTERNS = [
  { name: 'SQLI_UNION_SELECT', regex: /\bunion\s+(all\s+)?select\b/i },
  { name: 'SQLI_BOOLEAN_OR', regex: /('|"|`)\s*or\s*('|"|`)?1\2?\s*=\s*('|"|`)?1/i },
  { name: 'SQLI_DROP_ALTER', regex: /;\s*(drop|alter|truncate)\s+(table|database)\b/i },
  { name: 'XSS_SCRIPT_TAG', regex: /<script\b[^>]*>/i },
  { name: 'XSS_INLINE_HANDLER', regex: /\b(onload|onerror|onclick)\s*=\s*['"][^'"]*['"]/i },
  { name: 'PATH_TRAVERSAL', regex: /(?:\.\.[/\\]){2,}|(?:^|[/\\])etc[/\\]passwd/i },
];

function detectInjectionProbe(req) {
  const targets = [];
  try {
    if (req.originalUrl) targets.push({ location: 'url', text: decodeURIComponent(req.originalUrl) });
  } catch (_e) {
    targets.push({ location: 'url', text: req.originalUrl });
  }

  if (req.query && Object.keys(req.query).length > 0) {
    targets.push({ location: 'query', text: JSON.stringify(req.query) });
  }
  if (req.body && typeof req.body === 'object' && Object.keys(req.body).length > 0) {
    targets.push({ location: 'body', text: JSON.stringify(req.body) });
  }

  for (const { location, text } of targets) {
    if (!text) continue;
    for (const pattern of INJECTION_PATTERNS) {
      if (pattern.regex.test(text)) {
        return { name: pattern.name, location };
      }
    }
  }
  return null;
}

async function securityMonitorMiddleware(req, res, next) {
  // Capture request metadata early in case it changes
  const ipAddress = req.ip || req.connection?.remoteAddress;
  const userAgent = req.headers['user-agent'] || 'unknown';
  const method = req.method;
  const route = req.originalUrl || req.url;

  // Phase 4 Dual-Key Pre-Route Authentication Peek (Inspect token early without blocking unauthenticated routes)
  let preAuthenticatedUserId = null;
  const authHeader = req.headers.authorization || '';
  if (authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) {
      try {
        const decoded = verifyToken(token);
        if (decoded && decoded.userId) {
          preAuthenticatedUserId = decoded.userId;
        }
      } catch (_tokenErr) {
        // Invalid or expired token: will be naturally handled by auth middleware if route requires auth
      }
    }
  }

  // Phase 3 & 4 Adaptive Threat Response: Check Dual-Key active temporary mitigation (User ID + IP address)
  const ipActorKey = `ip:${ipAddress || 'unknown'}`;
  const effectiveUserId = req.user?.id || preAuthenticatedUserId;
  const userActorKey = effectiveUserId ? `user:${effectiveUserId}` : null;

  const mitigation = (userActorKey && isTemporarilyMitigated(userActorKey)) || isTemporarilyMitigated(ipActorKey);

  if (mitigation && mitigation.delayMs > 0) {
    res.setHeader('X-Security-Mitigation', mitigation.level);
    res.setHeader('X-Security-Throttled', 'true');
    // Non-blocking protective delay
    await new Promise((resolve) => setTimeout(resolve, mitigation.delayMs));
  }

  // Phase 4: Proactive WAF-Style Injection & Malicious Probe Detection
  const injectionProbe = detectInjectionProbe(req);
  if (injectionProbe) {
    recordEvent({
      eventType: 'INJECTION_PROBE',
      ipAddress,
      userAgent,
      userId: effectiveUserId || null,
      route,
      method,
      customSeverity: 'HIGH',
      metadata: {
        detectedSignature: injectionProbe.name,
        targetLocation: injectionProbe.location,
        reason: 'MALICIOUS_INPUT_PATTERN_PROBE',
      },
    }).catch(() => {});
  }

  res.on('finish', () => {
    const statusCode = res.statusCode;
    const finalUserId = req.user?.id || preAuthenticatedUserId || null;

    // 1. Monitor 401 Unauthorized probing (excluding login route which is tracked by authController)
    if (statusCode === 401 && !route.startsWith('/api/auth/login')) {
      recordEvent({
        eventType: 'UNAUTHORIZED_ACCESS',
        ipAddress,
        userAgent,
        userId: finalUserId,
        route,
        method,
        metadata: {
          statusCode,
          reason: 'AUTHENTICATION_REQUIRED_OR_INVALID',
        },
      });
    }

    // 2. Monitor 403 Forbidden violations (e.g., IDOR attempts, unauthorized role/state changes)
    else if (statusCode === 403) {
      const isIdorCandidate =
        route.includes('/requirements/') ||
        route.includes('/ai/enhance-image') ||
        route.includes('/orders/') ||
        route.includes('/products/');

      recordEvent({
        eventType: isIdorCandidate ? 'IDOR_ATTEMPT' : 'UNAUTHORIZED_ACCESS',
        ipAddress,
        userAgent,
        userId: finalUserId,
        route,
        method,
        metadata: {
          statusCode,
          reason: isIdorCandidate ? 'OBJECT_ACCESS_DENIED_IDOR' : 'ROLE_PERMISSION_DENIED',
        },
      });
    }

    // 3. Monitor 429 Rate Limit hits
    else if (statusCode === 429) {
      recordEvent({
        eventType: 'RATE_LIMIT_HIT',
        ipAddress,
        userAgent,
        userId: finalUserId,
        route,
        method,
        metadata: {
          statusCode,
          reason: 'RATE_LIMIT_EXCEEDED',
        },
      });
    }
  });

  next();
}

module.exports = securityMonitorMiddleware;
