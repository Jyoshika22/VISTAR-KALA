const ApiError = require('../utils/ApiError');

// Standard UUID format (v1-v5)
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Validates route parameters to ensure they match standard UUID format.
 * Returns HTTP 400 with a clean error message rather than exposing database errors.
 */
function validateUuid(paramName = 'id') {
  return (req, res, next) => {
    const val = req.params[paramName];
    if (val && !UUID_REGEX.test(val)) {
      return next(new ApiError(400, `Invalid ${paramName} format: must be a valid UUID`));
    }
    next();
  };
}

function validateUuidParam(req, res, next, id, paramName) {
  if (!UUID_REGEX.test(id)) {
    return next(new ApiError(400, `Invalid ${paramName || 'id'} format: must be a valid UUID`));
  }
  next();
}

module.exports = { validateUuid, validateUuidParam, UUID_REGEX };
