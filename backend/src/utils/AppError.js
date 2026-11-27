// One error class for the whole API. Controllers and services `throw` these,
// and middleware/errorHandler.js turns them into the same JSON shape every time:
//   { "error": { "code": "LISTING_NOT_FOUND", "message": "...", "details": {...} } }
class AppError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

const badRequest = (message, details) => new AppError(400, 'VALIDATION_ERROR', message, details);
const unauthorized = (code, message) => new AppError(401, code, message);
const forbidden = (code, message) => new AppError(403, code, message);
const notFound = (code, message) => new AppError(404, code, message);
const conflict = (code, message) => new AppError(409, code, message);

module.exports = { AppError, badRequest, unauthorized, forbidden, notFound, conflict };
