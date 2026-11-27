// SERVICE B - Listings and Search.
const { getSql } = require('../db');
const { mapListing } = require('../db/mappers');
const { notFound, conflict } = require('../utils/AppError');
const { escapeLike } = require('../utils/validators');
const { setting } = require('../config');
const rules = require('../rules/marketplaceRules');
const { enforce } = require('../rules/enforce');
const cloudinaryService = require('./cloudinaryService');
const { publishEvent } = require('../utils/events');
const logger = require('../utils/logger');

const SORTS = {
  newest: 'l.created_at DESC',
  oldest: 'l.created_at ASC',
  price_asc: 'l.price ASC, l.created_at DESC',
  price_desc: 'l.price DESC, l.created_at DESC',
};

// Search + filter + sort + paginate. The query is built from pieces, so we use
// sql.query(text, params): every value still goes in as a $n parameter.
async function search({ q, category, condition, minPrice, maxPrice, sort = 'newest', page = 1, limit = 12 }) {
  const sql = getSql();
  const params = [];
  const add = (value) => { params.push(value); return `$${params.length}`; };

  // Business rules: hidden/removed/sold never appear, and neither do listings of suspended sellers.
  const where = ["l.status IN ('available', 'reserved')", "u.status = 'active'"];
  if (q) {
    const pattern = add(`%${escapeLike(q)}%`);
    where.push(`(l.title ILIKE ${pattern} OR l.description ILIKE ${pattern})`);
  }
  if (category) where.push(`l.category = ${add(category)}`);
  if (condition) where.push(`l.condition = ${add(condition)}`);
  if (minPrice !== undefined) where.push(`l.price >= ${add(minPrice)}`);
  if (maxPrice !== undefined) where.push(`l.price <= ${add(maxPrice)}`);

  const text = `
    SELECT l.*, u.name AS seller_name, u.faculty AS seller_faculty, count(*) OVER () AS total_count
    FROM listings l JOIN users u ON u.id = l.seller_id
    WHERE ${where.join(' AND ')}
    ORDER BY ${SORTS[sort]}
    LIMIT ${add(limit)} OFFSET ${add((page - 1) * limit)}`;

  const rows = await sql.query(text, params);
  const total = rows[0] ? Number(rows[0].total_count) : 0;
  return { items: rows.map(mapListing), page, limit, total, totalPages: Math.ceil(total / limit) };
}

async function findById(id) {
  const sql = getSql();
  const rows = await sql`
    SELECT l.*, u.name AS seller_name, u.faculty AS seller_faculty
    FROM listings l JOIN users u ON u.id = l.seller_id
    WHERE l.id = ${id}`;
  return mapListing(rows[0]);
}

async function findActiveRequest(listingId) {
  const sql = getSql();
  const rows = await sql`
    SELECT id, status, buyer_id FROM requests
    WHERE listing_id = ${listingId} AND status IN ('pending', 'accepted')`;
  return rows[0] || null;
}

async function getForViewer(id, viewer) {
  const listing = await findById(id);
  enforce(rules.canView(listing, viewer));
  // The seller also gets to see the current active request (to accept/decline it quickly).
  if (listing.sellerId === viewer.id) {
    const active = await findActiveRequest(id);
    listing.activeRequest = active ? { id: active.id, status: active.status } : null;
  }
  return listing;
}

async function listMine(sellerId) {
  const sql = getSql();
  const rows = await sql`
    SELECT l.*,
      (SELECT count(*) FROM requests r WHERE r.listing_id = l.id) AS request_count
    FROM listings l
    WHERE l.seller_id = ${sellerId} AND l.status <> 'removed'
    ORDER BY l.created_at DESC`;
  return rows.map((row) => ({ ...mapListing(row), requestCount: Number(row.request_count) }));
}

async function create(sellerId, data) {
  const sql = getSql();
  // Business rule: limit of active listings per student (stops spam sellers).
  const counted = await sql`
    SELECT count(*) AS n FROM listings WHERE seller_id = ${sellerId} AND status IN ('available', 'reserved')`;
  enforce(rules.canCreateListing(Number(counted[0].n), Number(setting('MAX_ACTIVE_LISTINGS', 10))));

  const images = await cloudinaryService.verifyImages(sellerId, data.images);
  const rows = await sql`
    INSERT INTO listings (seller_id, title, description, price, category, condition, images)
    VALUES (${sellerId}, ${data.title}, ${data.description}, ${data.price}, ${data.category},
            ${data.condition}, ${JSON.stringify(images)}::jsonb)
    RETURNING *`;
  const listing = mapListing(rows[0]);
  await publishEvent('ListingCreated', { listingId: listing.id, sellerId, category: listing.category });
  return listing;
}

// PUT = replace all editable fields (the client sends the complete listing).
async function update(id, userId, data) {
  const sql = getSql();
  const existing = await findById(id);
  if (!existing) throw notFound('LISTING_NOT_FOUND', 'Listing not found.');
  enforce(rules.canEdit(existing, userId));

  const images = await cloudinaryService.verifyImages(userId, data.images);
  // "AND status = 'available'" guards against a buyer reserving it between our check and this update.
  const rows = await sql`
    UPDATE listings SET title = ${data.title}, description = ${data.description}, price = ${data.price},
      category = ${data.category}, condition = ${data.condition}, images = ${JSON.stringify(images)}::jsonb,
      updated_at = now()
    WHERE id = ${id} AND seller_id = ${userId} AND status = 'available'
    RETURNING *`;
  if (!rows[0]) throw conflict('LISTING_CHANGED', 'The listing changed while you were editing (maybe it was reserved). Reload and try again.');

  // Photos that were removed in the edit are deleted from Cloudinary too.
  const keep = new Set(images.map((image) => image.publicId));
  await cloudinaryService.destroyImages(existing.images.map((i) => i.publicId).filter((pid) => !keep.has(pid)));
  logger.audit('LISTING_UPDATED', { listingId: id, userId });
  return mapListing(rows[0]);
}

// Mark as sold. If an ACCEPTED request exists, it becomes "completed" (Service C) in the same statement.
async function markSold(id, userId) {
  const sql = getSql();
  const listing = await findById(id);
  if (!listing) throw notFound('LISTING_NOT_FOUND', 'Listing not found.');
  const active = await findActiveRequest(id);
  enforce(rules.canMarkSold(listing, userId, active));

  const rows = await sql`
    WITH sold AS (
      UPDATE listings SET status = 'sold', updated_at = now()
      WHERE id = ${id} AND seller_id = ${userId} AND status = ${listing.status}
      RETURNING *
    ), completed AS (
      UPDATE requests SET status = 'completed', updated_at = now()
      WHERE listing_id IN (SELECT id FROM sold) AND status = 'accepted'
      RETURNING id
    )
    SELECT sold.*, (SELECT count(*) FROM completed) AS completed_requests FROM sold`;
  if (!rows[0]) throw conflict('LISTING_CHANGED', 'The listing changed in the meantime. Reload and try again.');

  await publishEvent('ListingSold', { listingId: id, sellerId: userId, completedRequests: Number(rows[0].completed_requests) });
  return { ...mapListing(rows[0]), completedRequests: Number(rows[0].completed_requests) };
}

async function remove(id, userId) {
  const sql = getSql();
  const listing = await findById(id);
  if (!listing) throw notFound('LISTING_NOT_FOUND', 'Listing not found.');
  enforce(rules.canDelete(listing, userId));

  const rows = await sql`
    DELETE FROM listings WHERE id = ${id} AND seller_id = ${userId} AND status IN ('available', 'sold')
    RETURNING id`;
  if (!rows[0]) throw conflict('LISTING_CHANGED', 'The listing changed in the meantime. Reload and try again.');
  await cloudinaryService.destroyImages(listing.images.map((image) => image.publicId));
  logger.audit('LISTING_DELETED', { listingId: id, userId });
}

module.exports = { search, findById, getForViewer, listMine, create, update, markSold, remove, SORTS };
