// SERVICE C - Purchase requests and message threads.
const { getSql, isUniqueViolation } = require('../db');
const { mapRequest, mapMessage } = require('../db/mappers');
const { notFound, forbidden, conflict } = require('../utils/AppError');
const rules = require('../rules/marketplaceRules');
const { enforce } = require('../rules/enforce');
const listingService = require('./listingService');
const { publishEvent } = require('../utils/events');

// Send a request = reserve the listing + create the request + save the first message,
// all in ONE SQL statement. Why one statement?
//   Two buyers can click "Request" at the same moment. With separate steps
//   ("is it available?" ... "ok, reserve it") BOTH could pass the check.
//   Here the UPDATE only succeeds "WHERE status = 'available'", and Postgres
//   locks the row, so exactly ONE buyer wins; the other gets 0 rows -> 409.
//   The unique index uq_one_active_request_per_listing is a second safety net.
async function create(buyerId, listingId, message) {
  const listing = await listingService.findById(listingId);
  enforce(rules.canRequest(listing, buyerId)); // 404 / 403 own listing / 409 reserved

  const sql = getSql();
  let rows;
  try {
    rows = await sql`
      WITH reserved AS (
        UPDATE listings SET status = 'reserved', updated_at = now()
        WHERE id = ${listingId} AND status = 'available' AND seller_id <> ${buyerId}
        RETURNING id, seller_id
      ), created AS (
        INSERT INTO requests (listing_id, buyer_id, seller_id)
        SELECT id, ${buyerId}::uuid, seller_id FROM reserved   -- ::uuid because values in a SELECT list default to text
        RETURNING *
      ), first_message AS (
        INSERT INTO messages (request_id, sender_id, body)
        SELECT id, ${buyerId}::uuid, ${message}::varchar FROM created
        RETURNING id
      )
      SELECT created.* FROM created`;
  } catch (error) {
    if (isUniqueViolation(error)) throw conflict('LISTING_RESERVED', 'This item was just reserved by another buyer.');
    throw error;
  }
  if (!rows[0]) throw conflict('LISTING_RESERVED', 'This item was just reserved by another buyer.');

  const request = mapRequest(rows[0]);
  await publishEvent('RequestCreated', { requestId: request.id, listingId, buyerId, sellerId: request.sellerId });
  return request;
}

const DETAIL_SELECT = `
  SELECT r.*, l.title AS listing_title, l.price AS listing_price, l.status AS listing_status,
         l.images->0->>'url' AS listing_image, b.name AS buyer_name, s.name AS seller_name
  FROM requests r
  JOIN listings l ON l.id = r.listing_id
  JOIN users b ON b.id = r.buyer_id
  JOIN users s ON s.id = r.seller_id`;

// "My requests" page: type=sent (I am the buyer) or type=received (I am the seller).
async function listForUser(userId, type, status) {
  const sql = getSql();
  const column = type === 'sent' ? 'r.buyer_id' : 'r.seller_id'; // chosen from a fixed list, never from user text
  const params = [userId];
  let text = `${DETAIL_SELECT} WHERE ${column} = $1`;
  if (status) { params.push(status); text += ` AND r.status = $2`; }
  text += ' ORDER BY r.updated_at DESC LIMIT 100';
  const rows = await sql.query(text, params);
  return rows.map(mapRequest);
}

async function getForParticipant(requestId, userId) {
  const sql = getSql();
  const rows = await sql.query(`${DETAIL_SELECT} WHERE r.id = $1`, [requestId]);
  const request = mapRequest(rows[0]);
  if (!request) throw notFound('REQUEST_NOT_FOUND', 'Request not found.');
  // Privacy: only the buyer and the seller may see a request and its messages.
  if (request.buyerId !== userId && request.sellerId !== userId) {
    throw forbidden('NOT_REQUEST_PARTICIPANT', 'This request does not belong to you.');
  }
  return request;
}

// accept (seller) / decline (seller) / cancel (buyer)
async function changeStatus(requestId, userId, newStatus) {
  const request = await getForParticipant(requestId, userId);
  enforce(rules.canChangeRequestStatus(request, userId, newStatus));
  const sql = getSql();

  let rows;
  if (newStatus === 'accepted') {
    // The listing simply stays "reserved" until the seller marks it as sold (Service B).
    rows = await sql`
      UPDATE requests SET status = 'accepted', updated_at = now()
      WHERE id = ${requestId} AND status = 'pending'
      RETURNING *`;
  } else {
    // Declined or cancelled -> the listing becomes available again (Service B), atomically.
    rows = await sql`
      WITH changed AS (
        UPDATE requests SET status = ${newStatus}, updated_at = now()
        WHERE id = ${requestId} AND status = ${request.status}
        RETURNING *
      ), released AS (
        UPDATE listings SET status = 'available', updated_at = now()
        WHERE id IN (SELECT listing_id FROM changed) AND status = 'reserved'
        RETURNING id
      )
      SELECT changed.* FROM changed`;
  }
  if (!rows[0]) throw conflict('REQUEST_CHANGED', 'The request changed in the meantime. Reload and try again.');

  await publishEvent('RequestStatusChanged', {
    requestId, listingId: request.listingId, from: request.status, to: newStatus, byUserId: userId,
  });
  return getForParticipant(requestId, userId);
}

async function listMessages(requestId, userId) {
  await getForParticipant(requestId, userId); // 404 / 403 checks
  const sql = getSql();
  const rows = await sql`
    SELECT m.*, u.name AS sender_name FROM messages m JOIN users u ON u.id = m.sender_id
    WHERE m.request_id = ${requestId}
    ORDER BY m.created_at ASC
    LIMIT 500`;
  return rows.map(mapMessage);
}

async function sendMessage(requestId, userId, body) {
  const request = await getForParticipant(requestId, userId);
  if (!rules.isThreadOpen(request.status)) {
    throw conflict('THREAD_CLOSED', `This conversation is closed because the request is ${request.status}.`);
  }
  const sql = getSql();
  const rows = await sql`
    WITH inserted AS (
      INSERT INTO messages (request_id, sender_id, body) VALUES (${requestId}, ${userId}, ${body}) RETURNING *
    ), touched AS (
      UPDATE requests SET updated_at = now() WHERE id = ${requestId} RETURNING id
    )
    SELECT inserted.*, u.name AS sender_name FROM inserted JOIN users u ON u.id = inserted.sender_id`;
  const recipientId = request.buyerId === userId ? request.sellerId : request.buyerId;
  await publishEvent('MessageSent', { requestId, senderId: userId, recipientId });
  return mapMessage(rows[0]);
}

module.exports = { create, listForUser, getForParticipant, changeStatus, listMessages, sendMessage };
