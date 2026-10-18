const { validationResult } = require('express-validator');
const ApiError = require('../utils/ApiError');
const { recordEvent } = require('../services/securityMonitor');

// Run after express-validator check(...) chains to surface validation errors.
function validate(req, res, next) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    const errorDetails = errors.array().map((e) => ({ field: e.path, message: e.msg }));

    // If validation fails on order endpoints, log as SUSPICIOUS_ORDER
    const route = req.originalUrl || req.url;
    if (route && route.includes('/orders')) {
      recordEvent({
        eventType: 'SUSPICIOUS_ORDER',
        ipAddress: req.ip || req.connection?.remoteAddress,
        userAgent: req.headers['user-agent'],
        userId: req.user?.id || null,
        route,
        method: req.method,
        metadata: {
          reason: 'SCHEMA_VALIDATION_FAILED',
          errors: errorDetails,
        },
      });
    }

    return next(new ApiError(400, 'Validation failed', errorDetails));
  }
  next();
}

module.exports = validate;
