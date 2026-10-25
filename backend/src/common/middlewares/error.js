const ApiError = require('../errors/ApiError');

function notFound(req, res) {
  res.status(404).json({
    success: false,
    error: { code: 'NOT_FOUND', message: 'Route not found' }
  });
}

function errorHandler(err, req, res, next) {
  // 1. Handle Zod validation errors cleanly (before any console.error inspection)
  if (err && (err.name === 'ZodError' || Array.isArray(err.issues))) {
    const issues = err.issues || err.errors || [];
    const message = issues.map(e => `${e.path?.join('.') || 'field'}: ${e.message}`).join(', ') || 'Validation error';
    return res.status(400).json({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message,
        details: issues
      }
    });
  }

  try {
    console.error(err);
  } catch (_) {
    console.error(err?.message || 'Error in request');
  }

  const status = err.status || err.statusCode || 500;
  const code = err.code || 'INTERNAL_ERROR';
  const message = err.message || 'Internal server error';

  // Structured client-facing details (e.g. hierarchy conflicts) from ApiError only.
  const details = err instanceof ApiError && status < 500 ? err.details : null;

  res.status(status).json({
    success: false,
    error: details ? { code, message, details } : { code, message }
  });
}

module.exports = { notFound, errorHandler };
