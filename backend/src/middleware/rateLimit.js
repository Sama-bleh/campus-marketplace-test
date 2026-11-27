// Sliding-window rate limiter (same idea as Lab 8's isRateLimited()).
// Used on login and register to slow down password guessing and spam sign-ups.
//
// HONEST LIMITATION (Lab 8, Idea 1): the counts live in memory, so every Lambda
// copy counts separately. It still stops simple attacks; a shared store (or
// API Gateway throttling / AWS WAF) would be the production upgrade.
const { AppError } = require('../utils/AppError');
const logger = require('../utils/logger');

// The real client IP. Behind API Gateway we read it from the request context
// that API Gateway itself fills in, NOT from the X-Forwarded-For header, which
// any client can fake (Lab 8 test S3).
function clientIp(req) {
  return req.apiGatewayEvent?.requestContext?.http?.sourceIp || req.socket?.remoteAddress || 'unknown';
}

function rateLimit({ name, max, windowMs }) {
  const hits = new Map(); // ip -> array of timestamps

  return (req, res, next) => {
    const now = Date.now();
    const ip = clientIp(req);
    const recent = (hits.get(ip) || []).filter((time) => now - time < windowMs);

    if (recent.length >= max) {
      const retryAfter = Math.ceil((windowMs - (now - recent[0])) / 1000);
      res.set('Retry-After', String(retryAfter));
      logger.warn('SECURITY_ALERT', { kind: 'RATE_LIMIT_EXCEEDED', limiter: name, ip, path: req.path });
      throw new AppError(429, 'TOO_MANY_REQUESTS', `Too many attempts. Try again in ${retryAfter} seconds.`);
    }

    recent.push(now);
    hits.set(ip, recent);
    if (hits.size > 10000) hits.clear(); // memory safety
    next();
  };
}

module.exports = { rateLimit, clientIp };
