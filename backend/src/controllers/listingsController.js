// SERVICE B controllers.
const v = require('../utils/validators');
const { badRequest } = require('../utils/AppError');
const listingService = require('../services/listingService');
const cloudinaryService = require('../services/cloudinaryService');
const { CATEGORIES, CONDITIONS } = require('../rules/marketplaceRules');

function validateListingBody(body) {
  const errors = {};
  if (!v.isText(body.title, 3, 100)) errors.title = 'Title must be 3 to 100 characters.';
  if (!v.isText(body.description, 10, 2000)) errors.description = 'Description must be 10 to 2000 characters.';
  if (!v.isPrice(body.price)) errors.price = 'Price must be a number from 0 to 1,000,000 with at most 2 decimals.';
  if (!CATEGORIES.includes(body.category)) errors.category = `Category must be one of: ${CATEGORIES.join(', ')}.`;
  if (!CONDITIONS.includes(body.condition)) errors.condition = `Condition must be one of: ${CONDITIONS.join(', ')}.`;
  if (!Array.isArray(body.images)) errors.images = 'images must be a list of uploaded photos.';
  v.throwIfErrors(errors, badRequest);
  return {
    title: body.title.trim(),
    description: body.description.trim(),
    price: body.price,
    category: body.category,
    condition: body.condition,
    images: body.images,
  };
}

function requireUuid(id) {
  if (!v.isUuid(id)) throw badRequest('Listing id must be a valid UUID.', { id: 'invalid' });
}

// GET /api/listings?q=&category=&condition=&minPrice=&maxPrice=&sort=&page=&limit=
async function search(req, res) {
  const query = req.query;
  const filters = {
    q: typeof query.q === 'string' ? query.q.trim() : undefined,
    category: query.category || undefined,
    condition: query.condition || undefined,
    minPrice: v.toNumberOrUndefined(query.minPrice),
    maxPrice: v.toNumberOrUndefined(query.maxPrice),
    sort: query.sort || 'newest',
    page: v.toNumberOrUndefined(query.page) ?? 1,
    limit: v.toNumberOrUndefined(query.limit) ?? 12,
  };

  const errors = {};
  if (filters.q && filters.q.length > 100) errors.q = 'Search text must be at most 100 characters.';
  if (filters.category && !CATEGORIES.includes(filters.category)) errors.category = 'Unknown category.';
  if (filters.condition && !CONDITIONS.includes(filters.condition)) errors.condition = 'Unknown condition.';
  for (const key of ['minPrice', 'maxPrice']) {
    if (filters[key] !== undefined && !(Number.isFinite(filters[key]) && filters[key] >= 0)) errors[key] = `${key} must be a number >= 0.`;
  }
  if (!errors.minPrice && !errors.maxPrice && filters.minPrice !== undefined && filters.maxPrice !== undefined &&
      filters.minPrice > filters.maxPrice) errors.maxPrice = 'maxPrice must be greater than or equal to minPrice.';
  if (!listingService.SORTS[filters.sort]) errors.sort = `sort must be one of: ${Object.keys(listingService.SORTS).join(', ')}.`;
  if (!Number.isInteger(filters.page) || filters.page < 1) errors.page = 'page must be a whole number >= 1.';
  if (!Number.isInteger(filters.limit) || filters.limit < 1 || filters.limit > 50) errors.limit = 'limit must be 1 to 50.';
  v.throwIfErrors(errors, badRequest);

  res.status(200).json(await listingService.search(filters));
}

// GET /api/listings/mine
async function listMine(req, res) {
  res.status(200).json(await listingService.listMine(req.user.id));
}

// GET /api/listings/:id
async function getOne(req, res) {
  requireUuid(req.params.id);
  res.status(200).json(await listingService.getForViewer(req.params.id, req.user));
}

// POST /api/listings
async function create(req, res) {
  const data = validateListingBody(req.body || {});
  const listing = await listingService.create(req.user.id, data);
  res.status(201).location(`/api/listings/${listing.id}`).json(listing);
}

// PUT /api/listings/:id
async function update(req, res) {
  requireUuid(req.params.id);
  const data = validateListingBody(req.body || {});
  res.status(200).json(await listingService.update(req.params.id, req.user.id, data));
}

// PATCH /api/listings/:id/status   body: { status: "sold" }
async function changeStatus(req, res) {
  requireUuid(req.params.id);
  const { status } = req.body || {};
  if (status !== 'sold') {
    // available<->reserved is driven by requests (Service C); hidden/removed by admins (Service A).
    throw badRequest('Sellers can only set status to "sold".', { status: 'must be "sold"' });
  }
  res.status(200).json(await listingService.markSold(req.params.id, req.user.id));
}

// DELETE /api/listings/:id
async function remove(req, res) {
  requireUuid(req.params.id);
  await listingService.remove(req.params.id, req.user.id);
  res.status(204).end(); // 204 No Content: success, nothing to send back
}

// POST /api/uploads/signatures
async function createUploadSignature(req, res) {
  res.status(201).json(cloudinaryService.createUploadSignature(req.user.id));
}

module.exports = { search, listMine, getOne, create, update, changeStatus, remove, createUploadSignature };
