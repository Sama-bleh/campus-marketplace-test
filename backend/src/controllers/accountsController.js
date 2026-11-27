// SERVICE A controllers. A controller = the HTTP layer:
//   1. read and VALIDATE the input (400 with a clear message per field),
//   2. call the service,
//   3. choose the status code and send JSON.
const v = require('../utils/validators');
const { badRequest } = require('../utils/AppError');
const authService = require('../services/authService');
const adminService = require('../services/adminService');
const { REPORT_ACTIONS } = require('../rules/marketplaceRules');

const allowedDomains = () =>
  (process.env.ALLOWED_EMAIL_DOMAINS || '').split(',').map((d) => d.trim().toLowerCase()).filter(Boolean);

// POST /api/auth/register   (Turnstile + rate limit run before this)
async function register(req, res) {
  const body = req.body || {};
  const email = v.normalizeEmail(body.email);
  const errors = {};
  if (!v.isText(body.name, 2, 80)) errors.name = 'Name must be 2 to 80 characters.';
  if (!v.isEmail(email)) errors.email = 'Enter a valid e-mail address.';
  else if (!v.isUniversityEmail(email, allowedDomains())) {
    errors.email = `Only university e-mails can register (${allowedDomains().map((d) => `@${d}`).join(', ')}).`;
  }
  if (!v.isStrongPassword(body.password)) {
    errors.password = 'Password must be 8-72 characters and contain at least one letter and one number.';
  }
  if (body.phone && !v.isPhone(body.phone)) errors.phone = 'Phone must be 7-20 digits (an optional + at the start).';
  if (!v.optionalText(body.faculty, 80)) errors.faculty = 'Faculty must be at most 80 characters.';
  v.throwIfErrors(errors, badRequest);

  const result = await authService.register({
    name: body.name.trim(), email, password: body.password,
    phone: body.phone?.trim(), faculty: body.faculty?.trim(),
  });
  res.status(201).json(result);
}

// POST /api/auth/login
async function login(req, res) {
  const body = req.body || {};
  const email = v.normalizeEmail(body.email);
  const errors = {};
  if (!v.isEmail(email)) errors.email = 'Enter a valid e-mail address.';
  if (typeof body.password !== 'string' || body.password.length === 0) errors.password = 'Password is required.';
  v.throwIfErrors(errors, badRequest);

  res.status(200).json(await authService.login({ email, password: body.password }));
}

// GET /api/users/me
async function getMe(req, res) {
  res.status(200).json(await authService.getProfile(req.user.id));
}

// PATCH /api/users/me  (partial update of name / phone / faculty)
async function updateMe(req, res) {
  const body = req.body || {};
  const allowed = ['name', 'phone', 'faculty'];
  const unknown = Object.keys(body).filter((key) => !allowed.includes(key));
  const errors = {};
  if (unknown.length) errors.fields = `These fields cannot be changed here: ${unknown.join(', ')}.`;
  if (Object.keys(body).length === 0) errors.fields = 'Send at least one of: name, phone, faculty.';
  if (body.name !== undefined && !v.isText(body.name, 2, 80)) errors.name = 'Name must be 2 to 80 characters.';
  if (body.phone && !v.isPhone(body.phone)) errors.phone = 'Phone must be 7-20 digits (an optional + at the start).';
  if (body.faculty && !v.isText(body.faculty, 1, 80)) errors.faculty = 'Faculty must be at most 80 characters.';
  v.throwIfErrors(errors, badRequest);

  const changes = {};
  for (const key of allowed) if (body[key] !== undefined) changes[key] = typeof body[key] === 'string' ? body[key].trim() : body[key];
  res.status(200).json(await authService.updateProfile(req.user.id, changes));
}

// PATCH /api/users/me/password
async function changePassword(req, res) {
  const { currentPassword, newPassword } = req.body || {};
  const errors = {};
  if (typeof currentPassword !== 'string' || !currentPassword) errors.currentPassword = 'Current password is required.';
  if (!v.isStrongPassword(newPassword)) {
    errors.newPassword = 'New password must be 8-72 characters and contain at least one letter and one number.';
  }
  v.throwIfErrors(errors, badRequest);
  await authService.changePassword(req.user.id, currentPassword, newPassword);
  res.status(200).json({ message: 'Password changed successfully.' });
}

// ---------------- admin ----------------

// GET /api/admin/stats
async function getStats(req, res) {
  res.status(200).json(await adminService.getStats());
}

// GET /api/admin/reports?status=open|actioned|dismissed
async function listReports(req, res) {
  const status = req.query.status || 'open';
  if (!['open', 'actioned', 'dismissed'].includes(status)) {
    throw badRequest('status must be open, actioned or dismissed.', { status: 'invalid' });
  }
  res.status(200).json(await adminService.listReports(status));
}

// PATCH /api/admin/reports/:id   body: { action: dismiss|hide|remove|suspend, note? }
async function reviewReport(req, res) {
  const { action, note } = req.body || {};
  const errors = {};
  if (!v.isUuid(req.params.id)) errors.id = 'Report id must be a valid UUID.';
  if (!REPORT_ACTIONS.includes(action)) errors.action = `action must be one of: ${REPORT_ACTIONS.join(', ')}.`;
  if (!v.optionalText(note, 500)) errors.note = 'Note must be at most 500 characters.';
  v.throwIfErrors(errors, badRequest);
  res.status(200).json(await adminService.reviewReport(req.params.id, req.user.id, action, note?.trim()));
}

// GET /api/admin/users?q=&status=
async function listUsers(req, res) {
  const { q, status } = req.query;
  if (status && !['active', 'suspended'].includes(status)) {
    throw badRequest('status must be active or suspended.', { status: 'invalid' });
  }
  if (q && q.length > 100) throw badRequest('Search text is too long.', { q: 'max 100 characters' });
  res.status(200).json(await adminService.listUsers({ q: q?.trim(), status }));
}

// PATCH /api/admin/users/:id/status   body: { status: suspended|active, reason? }
async function setUserStatus(req, res) {
  const { status, reason } = req.body || {};
  const errors = {};
  if (!v.isUuid(req.params.id)) errors.id = 'User id must be a valid UUID.';
  if (!['suspended', 'active'].includes(status)) errors.status = 'status must be suspended or active.';
  if (status === 'suspended' && !v.isText(reason, 5, 300)) errors.reason = 'Give a reason of 5 to 300 characters.';
  v.throwIfErrors(errors, badRequest);
  res.status(200).json(await adminService.setUserStatus(req.params.id, req.user.id, status, reason?.trim()));
}

module.exports = {
  register, login, getMe, updateMe, changePassword,
  getStats, listReports, reviewReport, listUsers, setUserStatus,
};
