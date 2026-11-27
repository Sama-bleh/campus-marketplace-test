// Turns a rule decision ({ ok:false, status, code, message }) into a thrown AppError.
const { AppError } = require('../utils/AppError');

function enforce(decision) {
  if (!decision.ok) throw new AppError(decision.status, decision.code, decision.message);
}

module.exports = { enforce };
