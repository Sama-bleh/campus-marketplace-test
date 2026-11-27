// Small, dependency-free validation helpers (same style as Labs 3-4).
// Rule from Lab 3: the frontend checks are only for convenience;
// the API ALWAYS checks again, because anyone can call it with curl/Postman.

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_PATTERN = /^\+?[0-9 ]{7,20}$/;

const isUuid = (value) => typeof value === 'string' && UUID_PATTERN.test(value);

function isText(value, min, max) {
  return typeof value === 'string' && value.trim().length >= min && value.trim().length <= max;
}

function optionalText(value, max) {
  return value === undefined || value === null || value === '' || isText(value, 1, max);
}

function normalizeEmail(email) {
  return typeof email === 'string' ? email.trim().toLowerCase() : '';
}

function isEmail(email) {
  return EMAIL_PATTERN.test(email) && email.length <= 254;
}

// Business rule: only university e-mails can register.
// "student@bue.edu.eg" is allowed for domain "bue.edu.eg"; so are sub-domains
// like "student@students.bue.edu.eg". "x@fakebue.edu.eg" is NOT allowed.
function isUniversityEmail(email, allowedDomains) {
  const domain = email.split('@')[1] || '';
  return allowedDomains.some((allowed) => domain === allowed || domain.endsWith(`.${allowed}`));
}

// bcrypt only uses the first 72 bytes of a password, so we cap the length.
function isStrongPassword(password) {
  return (
    typeof password === 'string' &&
    password.length >= 8 &&
    Buffer.byteLength(password, 'utf8') <= 72 &&
    /[A-Za-z]/.test(password) &&
    /[0-9]/.test(password)
  );
}

const isPhone = (value) => typeof value === 'string' && PHONE_PATTERN.test(value.trim());

function isPrice(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1000000 &&
    Math.abs(Math.round(value * 100) - value * 100) < 1e-6; // at most 2 decimals (19.99*100 = 1998.9999... in JS!)
}

// Query-string numbers arrive as text: "150" -> 150, "" -> undefined, "abc" -> NaN
function toNumberOrUndefined(value) {
  if (value === undefined || value === '') return undefined;
  return Number(value);
}

// Turns { field: 'message' } into a 400 if anything is wrong.
function throwIfErrors(errors, badRequest) {
  if (Object.keys(errors).length > 0) {
    throw badRequest('Some fields are missing or invalid.', errors);
  }
}

// Escape % and _ so a user searching for "100%" does not match everything.
const escapeLike = (text) => text.replace(/[\\%_]/g, (char) => `\\${char}`);

module.exports = {
  isUuid, isText, optionalText, normalizeEmail, isEmail, isUniversityEmail,
  isStrongPassword, isPhone, isPrice, toNumberOrUndefined, throwIfErrors, escapeLike,
};
