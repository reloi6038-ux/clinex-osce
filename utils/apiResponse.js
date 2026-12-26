'use strict';

/**
 * Standardised success response.
 */
function success(res, data, statusCode = 200) {
  return res.status(statusCode).json({
    success: true,
    data,
  });
}

/**
 * Standardised error response.
 *
 * error(res, message, statusCode)
 * error(res, message, statusCode, { code, details })
 * error(res, message, statusCode, details)      // backwards compatible
 */
function error(res, message, statusCode = 500, optionsOrDetails = null) {
  const payload = {
    success: false,
    error: message,
  };

  if (optionsOrDetails !== null && optionsOrDetails !== undefined) {
    if (typeof optionsOrDetails === 'object' && !Array.isArray(optionsOrDetails)) {
      if (optionsOrDetails.code) payload.code = optionsOrDetails.code;
      if (optionsOrDetails.details !== undefined) payload.details = optionsOrDetails.details;
    } else {
      payload.details = optionsOrDetails;
    }
  }

  return res.status(statusCode).json(payload);
}

module.exports = { success, error };
