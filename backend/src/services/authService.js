// SERVICE A - Accounts: registration, login, profile, password change.
// The service layer knows the DATA and the RULES; it never sees req/res.
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { getSql, isUniqueViolation } = require('../db');
const { mapUser } = require('../db/mappers');
const { conflict, unauthorized, forbidden, notFound } = require('../utils/AppError');
const { setting } = require('../config');
const logger = require('../utils/logger');

// bcryptjs = the bcrypt algorithm in pure JavaScript. We use it instead of the
// "bcrypt" package because that one contains compiled C++ code: if you build the
// Lambda zip on Windows, the Windows binary will NOT run on Lambda's Linux.
const BCRYPT_ROUNDS = 10;

function issueToken(user) {
  return jwt.sign({ sub: user.id, role: user.role }, process.env.JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn: setting('JWT_EXPIRES_IN', '2h'),
    issuer: 'campus-marketplace',
  });
}

async function register({ name, email, password, phone, faculty }) {
  const sql = getSql();
  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  try {
    const rows = await sql`
      INSERT INTO users (name, email, password_hash, phone, faculty)
      VALUES (${name}, ${email}, ${passwordHash}, ${phone || null}, ${faculty || null})
      RETURNING *`;
    const user = mapUser(rows[0]);
    logger.audit('USER_REGISTERED', { userId: user.id });
    return { user, token: issueToken(user) };
  } catch (error) {
    if (isUniqueViolation(error)) throw conflict('EMAIL_TAKEN', 'An account with this e-mail already exists.');
    throw error;
  }
}

let dummyHash = null; // used so a wrong e-mail takes as long as a wrong password

async function login({ email, password }) {
  const sql = getSql();
  const rows = await sql`SELECT * FROM users WHERE email = ${email}`;
  const row = rows[0];

  // Always run bcrypt, even when the e-mail does not exist. Otherwise an attacker
  // can measure the response time and learn which e-mails are registered.
  if (!dummyHash) dummyHash = await bcrypt.hash('timing-safe-dummy-1', BCRYPT_ROUNDS);
  const passwordOk = await bcrypt.compare(password, row ? row.password_hash : dummyHash);

  if (!row || !passwordOk) {
    logger.warn('LOGIN_FAILED', { email });
    throw unauthorized('INVALID_CREDENTIALS', 'Wrong e-mail or password.');
  }
  if (row.status === 'suspended') {
    throw forbidden('ACCOUNT_SUSPENDED', 'Your account is suspended. Contact the administrators.');
  }
  const user = mapUser(row);
  return { user, token: issueToken(user) };
}

async function getProfile(userId) {
  const sql = getSql();
  const rows = await sql`
    SELECT u.*,
      (SELECT count(*) FROM listings l WHERE l.seller_id = u.id AND l.status IN ('available','reserved')) AS active_listings,
      (SELECT count(*) FROM listings l WHERE l.seller_id = u.id AND l.status = 'sold') AS sold_listings
    FROM users u WHERE u.id = ${userId}`;
  if (!rows[0]) throw notFound('USER_NOT_FOUND', 'User not found.');
  return {
    ...mapUser(rows[0]),
    stats: { activeListings: Number(rows[0].active_listings), soldListings: Number(rows[0].sold_listings) },
  };
}

// Partial update: only the fields that were sent are changed (that is why it is PATCH).
async function updateProfile(userId, changes) {
  const sql = getSql();
  const rows = await sql`
    UPDATE users SET
      name       = COALESCE(${changes.name ?? null}, name),
      phone      = CASE WHEN ${changes.phone !== undefined}::boolean THEN ${changes.phone || null} ELSE phone END,
      faculty    = CASE WHEN ${changes.faculty !== undefined}::boolean THEN ${changes.faculty || null} ELSE faculty END,
      updated_at = now()
    WHERE id = ${userId}
    RETURNING *`;
  logger.audit('PROFILE_UPDATED', { userId, fields: Object.keys(changes) });
  return mapUser(rows[0]);
}

// Business rule: you must prove you know the current password, and the new one must differ.
async function changePassword(userId, currentPassword, newPassword) {
  const sql = getSql();
  const rows = await sql`SELECT password_hash FROM users WHERE id = ${userId}`;
  const ok = rows[0] && (await bcrypt.compare(currentPassword, rows[0].password_hash));
  if (!ok) throw unauthorized('INVALID_CREDENTIALS', 'Your current password is wrong.');
  if (await bcrypt.compare(newPassword, rows[0].password_hash)) {
    throw conflict('SAME_PASSWORD', 'The new password must be different from the current one.');
  }
  const newHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
  await sql`UPDATE users SET password_hash = ${newHash}, updated_at = now() WHERE id = ${userId}`;
  logger.audit('PASSWORD_CHANGED', { userId });
}

module.exports = { register, login, getProfile, updateProfile, changePassword };
