// JWT authentication + role checks (Service A provides this; B and C use it).
//
// Flow for every protected request:
//   1. Read "Authorization: Bearer <token>"          -> missing  = 401
//   2. Verify the signature and expiry with JWT_SECRET -> bad/old  = 401
//   3. Load the user from the DATABASE               -> gone     = 401
//   4. Check the account is active                   -> suspended = 403
//
// Step 3 costs one small query, but it means a suspension works IMMEDIATELY,
// even for a token that was issued before the admin suspended the user.
const jwt = require('jsonwebtoken');
const { getSql } = require('../db');
const { unauthorized, forbidden } = require('../utils/AppError');

async function requireAuth(req, res, next) {
  const header = req.get('Authorization') || '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) {
    throw unauthorized('AUTH_REQUIRED', 'Please log in to continue.');
  }

  let payload;
  try {
    payload = jwt.verify(token, process.env.JWT_SECRET, {
      algorithms: ['HS256'], // never accept "alg: none" or other algorithms
      issuer: 'campus-marketplace',
    });
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      throw unauthorized('TOKEN_EXPIRED', 'Your session has expired. Please log in again.');
    }
    throw unauthorized('INVALID_TOKEN', 'Invalid authentication token.');
  }

  const sql = getSql();
  const rows = await sql`
    SELECT id, name, email, role, status FROM users WHERE id = ${payload.sub}`;
  const user = rows[0];
  if (!user) throw unauthorized('INVALID_TOKEN', 'This account no longer exists.');
  if (user.status === 'suspended') {
    throw forbidden('ACCOUNT_SUSPENDED', 'Your account is suspended. Contact the administrators.');
  }

  req.user = user; // { id, name, email, role, status } for the controllers
  next();
}

// Usage: router.get('/reports', requireAuth, requireRole('admin'), controller.listReports)
function requireRole(role) {
  return (req, res, next) => {
    if (!req.user || req.user.role !== role) {
      throw forbidden('FORBIDDEN', 'You do not have permission to do this.');
    }
    next();
  };
}

module.exports = { requireAuth, requireRole };
