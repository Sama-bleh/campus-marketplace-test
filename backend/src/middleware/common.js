// Small middleware used by every service.
const logger = require('../utils/logger');
const { AppError } = require('../utils/AppError');

// Security headers on every API answer (Lab 5 Part 13 / Lab 8 "headers middleware").
function securityHeaders(req, res, next) {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
    'Cache-Control': 'no-store', // API answers contain personal data: never cache
  });
  next();
}

// One log line per request -> CloudWatch Logs. No bodies, no tokens.
function requestLogger(req, res, next) {
  const started = Date.now();
  res.on('finish', () => {
    logger.info('REQUEST', {
      method: req.method,
      path: req.path,
      status: res.statusCode,
      ms: Date.now() - started,
      userId: req.user?.id,
    });
  });
  next();
}

function notFoundHandler(req, res) {
  res.status(404).json({
    error: { code: 'ROUTE_NOT_FOUND', message: `No route for ${req.method} ${req.path}` },
  });
}

// The central error handler. Express 5 sends errors thrown in async handlers here
// automatically, so controllers do not need try/catch.
// eslint-disable-next-line no-unused-vars
function errorHandler(error, req, res, next) {
  // Body was not valid JSON / too large (thrown by express.json())
  if (error.type === 'entity.parse.failed') {
    return res.status(400).json({ error: { code: 'INVALID_JSON', message: 'The request body is not valid JSON.' } });
  }
  if (error.type === 'entity.too.large') {
    return res.status(413).json({ error: { code: 'PAYLOAD_TOO_LARGE', message: 'The request body is too large.' } });
  }

  if (error instanceof AppError) {
    const body = { error: { code: error.code, message: error.message } };
    if (error.details) body.error.details = error.details;
    return res.status(error.status).json(body);
  }

  // Anything else is a bug or an outage: log the details, show a safe message.
  // (Lab 3 trust boundary: never leak stack traces or SQL to the client.)
  logger.error('UNHANDLED_ERROR', { method: req.method, path: req.path, message: error.message, stack: error.stack });
  return res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Something went wrong on the server.' } });
}

module.exports = { securityHeaders, requestLogger, notFoundHandler, errorHandler };
