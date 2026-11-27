// SERVICE C controllers.
const v = require('../utils/validators');
const { badRequest } = require('../utils/AppError');
const requestService = require('../services/requestService');
const reportService = require('../services/reportService');
const { REPORT_REASONS } = require('../rules/marketplaceRules');

const REQUEST_STATUSES = ['pending', 'accepted', 'declined', 'cancelled', 'completed'];

function requireUuid(id, name = 'Request id') {
  if (!v.isUuid(id)) throw badRequest(`${name} must be a valid UUID.`, { id: 'invalid' });
}

// POST /api/requests   body: { listingId, message }
async function create(req, res) {
  const { listingId, message } = req.body || {};
  const errors = {};
  if (!v.isUuid(listingId)) errors.listingId = 'listingId must be a valid UUID.';
  if (!v.isText(message, 1, 1000)) errors.message = 'Write a message of 1 to 1000 characters for the seller.';
  v.throwIfErrors(errors, badRequest);

  const request = await requestService.create(req.user.id, listingId, message.trim());
  res.status(201).location(`/api/requests/${request.id}`).json(request);
}

// GET /api/requests?type=sent|received&status=
async function list(req, res) {
  const type = req.query.type || 'sent';
  const status = req.query.status || undefined;
  const errors = {};
  if (!['sent', 'received'].includes(type)) errors.type = 'type must be sent or received.';
  if (status && !REQUEST_STATUSES.includes(status)) errors.status = `status must be one of: ${REQUEST_STATUSES.join(', ')}.`;
  v.throwIfErrors(errors, badRequest);
  res.status(200).json(await requestService.listForUser(req.user.id, type, status));
}

// GET /api/requests/:id
async function getOne(req, res) {
  requireUuid(req.params.id);
  res.status(200).json(await requestService.getForParticipant(req.params.id, req.user.id));
}

// PATCH /api/requests/:id/status   body: { status: accepted|declined|cancelled }
async function changeStatus(req, res) {
  requireUuid(req.params.id);
  const { status } = req.body || {};
  if (!['accepted', 'declined', 'cancelled'].includes(status)) {
    throw badRequest('status must be accepted, declined or cancelled.', { status: 'invalid' });
  }
  res.status(200).json(await requestService.changeStatus(req.params.id, req.user.id, status));
}

// GET /api/requests/:id/messages
async function listMessages(req, res) {
  requireUuid(req.params.id);
  res.status(200).json(await requestService.listMessages(req.params.id, req.user.id));
}

// POST /api/requests/:id/messages   body: { body }
async function sendMessage(req, res) {
  requireUuid(req.params.id);
  const { body } = req.body || {};
  if (!v.isText(body, 1, 1000)) throw badRequest('Message must be 1 to 1000 characters.', { body: 'invalid' });
  res.status(201).json(await requestService.sendMessage(req.params.id, req.user.id, body.trim()));
}

// POST /api/reports   body: { listingId, reason, note? }
async function createReport(req, res) {
  const { listingId, reason, note } = req.body || {};
  const errors = {};
  if (!v.isUuid(listingId)) errors.listingId = 'listingId must be a valid UUID.';
  if (!REPORT_REASONS.includes(reason)) errors.reason = `reason must be one of: ${REPORT_REASONS.join(', ')}.`;
  if (!v.optionalText(note, 500)) errors.note = 'Note must be at most 500 characters.';
  if (reason === 'other' && !v.isText(note, 5, 500)) errors.note = 'Please explain the problem (5-500 characters) when the reason is "other".';
  v.throwIfErrors(errors, badRequest);

  const result = await reportService.create(req.user.id, { listingId, reason, note: note?.trim() });
  res.status(201).json(result);
}

module.exports = { create, list, getOne, changeStatus, listMessages, sendMessage, createReport };
