function notFound(req, res) {
  res.status(404).json({
    success: false,
    error: { code: 'NOT_FOUND', message: 'Route not found' }
  });
}

function errorHandler(err, req, res, next) {
  console.error(err);

  // Handle Zod validation errors cleanly if uncaught
  if (err.name === 'ZodError') {
    return res.status(400).json({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: err.errors?.map(e => `${e.path.join('.')}: ${e.message}`).join(', ') || 'Validation error',
        details: err.errors
      }
    });
  }

  const status = err.status || err.statusCode || 500;
  const code = err.code || 'INTERNAL_ERROR';
  const message = err.message || 'Internal server error';

  res.status(status).json({
    success: false,
    error: { code, message }
  });
}

module.exports = { notFound, errorHandler };
