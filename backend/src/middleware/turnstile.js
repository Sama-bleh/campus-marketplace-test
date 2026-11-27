// Cloudflare Turnstile check (Lab 5, Part O1) - protects POST /api/auth/register.
// The widget in the browser produces a one-time token and the frontend sends it
// in the X-Turnstile-Token header. ONLY the server (which knows the secret key)
// can ask Cloudflare whether that token is real.
const { AppError, forbidden } = require('../utils/AppError');
const logger = require('../utils/logger');

const VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

async function verifyTurnstile(req, res, next) {
  const token = req.get('X-Turnstile-Token');
  if (!token) throw forbidden('BOT_CHECK_FAILED', 'Please complete the "I am human" check.');

  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) {
    // Fail CLOSED: a missing secret must block registration, not silently allow bots.
    throw new Error('TURNSTILE_SECRET_KEY is not set');
  }

  let result;
  try {
    const response = await fetch(VERIFY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ secret, response: token }),
      signal: AbortSignal.timeout(5000), // never hang the API on a slow call
    });
    result = await response.json();
  } catch (error) {
    logger.error('TURNSTILE_UNREACHABLE', { message: error.message });
    throw new AppError(502, 'BOT_CHECK_UNAVAILABLE', 'The bot check service is not reachable. Try again.');
  }

  if (!result.success) {
    logger.warn('TURNSTILE_REJECTED', { codes: result['error-codes'] });
    throw forbidden('BOT_CHECK_FAILED', 'Bot check failed. Please try again.');
  }
  next();
}

module.exports = verifyTurnstile;
