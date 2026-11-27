// =====================================================================
// THE BUSINESS RULES of Campus Marketplace, in one file.
//
// These functions are "pure": they take plain values and return a decision.
// No database, no req/res. That makes them:
//   - easy to unit test (tests/rules.test.js),
//   - easy to show in the report ("this is our status workflow"),
//   - the reason our services are NOT "CRUD only" (see the Final Report rules).
//
// Each check returns either { ok: true } or { ok: false, status, code, message }.
// =====================================================================

const LISTING_STATUSES = ['available', 'reserved', 'sold', 'hidden', 'removed'];
const CATEGORIES = ['electronics', 'furniture', 'books', 'notes', 'calculators', 'clothing', 'other'];
const CONDITIONS = ['new', 'like_new', 'good', 'fair', 'poor'];
const REPORT_REASONS = ['scam', 'prohibited', 'wrong_category', 'offensive', 'other'];
const REPORT_ACTIONS = ['dismiss', 'hide', 'remove', 'suspend'];
const ACTIVE_REQUEST_STATUSES = ['pending', 'accepted'];

const OK = { ok: true };
const deny = (status, code, message) => ({ ok: false, status, code, message });

// ---------------------------------------------------------------------
// Listing status workflow (Service B)
//
//   available --(buyer sends request)--> reserved --(seller marks sold)--> sold
//       ^                                   |
//       +----(request declined/cancelled)---+
//   available/reserved --(admin or auto-moderation)--> hidden --(restored)--> available
//   any --(admin)--> removed   (final)
// ---------------------------------------------------------------------

// Who may see a listing's details page?
function canView(listing, viewer) {
  if (!listing) return deny(404, 'LISTING_NOT_FOUND', 'Listing not found.');
  const isOwner = viewer && listing.sellerId === viewer.id;
  const isAdmin = viewer && viewer.role === 'admin';
  if ((listing.status === 'hidden' || listing.status === 'removed') && !isOwner && !isAdmin) {
    // Business rule: hidden listings are invisible to normal users (404, not 403,
    // so we do not even reveal that the listing exists).
    return deny(404, 'LISTING_NOT_FOUND', 'Listing not found.');
  }
  return OK;
}

// Editing is only allowed while nobody is negotiating for the item.
function canEdit(listing, userId) {
  if (listing.sellerId !== userId) return deny(403, 'NOT_LISTING_OWNER', 'You can only edit your own listings.');
  if (listing.status !== 'available') {
    return deny(409, 'LISTING_NOT_EDITABLE',
      `A ${listing.status} listing cannot be edited. Only available listings can be changed.`);
  }
  return OK;
}

function canDelete(listing, userId) {
  if (listing.sellerId !== userId) return deny(403, 'NOT_LISTING_OWNER', 'You can only delete your own listings.');
  if (listing.status === 'reserved') {
    return deny(409, 'LISTING_RESERVED', 'This listing is reserved. Decline or complete the request first.');
  }
  if (listing.status === 'hidden' || listing.status === 'removed') {
    // Stops a reported scammer from deleting the evidence before an admin looks at it.
    return deny(409, 'LISTING_UNDER_MODERATION', 'This listing is under moderation and cannot be deleted.');
  }
  return OK;
}

// activeRequest = the pending/accepted request on this listing, or null.
function canMarkSold(listing, userId, activeRequest) {
  if (listing.sellerId !== userId) return deny(403, 'NOT_LISTING_OWNER', 'You can only change your own listings.');
  if (listing.status === 'sold') return deny(409, 'ALREADY_SOLD', 'This listing is already marked as sold.');
  if (listing.status !== 'available' && listing.status !== 'reserved') {
    return deny(409, 'INVALID_STATUS_CHANGE', `A ${listing.status} listing cannot be marked as sold.`);
  }
  if (activeRequest && activeRequest.status === 'pending') {
    return deny(409, 'REQUEST_PENDING', 'Accept or decline the pending request before marking the item as sold.');
  }
  return OK;
}

// Max number of listings that are "live" (available or reserved) per seller.
function canCreateListing(activeListingCount, maxActive) {
  if (activeListingCount >= maxActive) {
    return deny(409, 'LISTING_LIMIT_REACHED',
      `You already have ${activeListingCount} active listings (maximum ${maxActive}). Mark some as sold or delete them first.`);
  }
  return OK;
}

// ---------------------------------------------------------------------
// Purchase requests (Service C)
// ---------------------------------------------------------------------

// Can this buyer send a request for this listing?
function canRequest(listing, buyerId) {
  if (!listing || listing.status === 'hidden' || listing.status === 'removed') {
    return deny(404, 'LISTING_NOT_FOUND', 'Listing not found.');
  }
  if (listing.sellerId === buyerId) {
    return deny(403, 'OWN_LISTING', 'You cannot send a request for your own listing.');
  }
  if (listing.status === 'reserved') {
    return deny(409, 'LISTING_RESERVED', 'This item is already reserved by another buyer.');
  }
  if (listing.status !== 'available') {
    return deny(409, 'LISTING_NOT_AVAILABLE', `This item is ${listing.status} and cannot be requested.`);
  }
  return OK;
}

// Who may move a request from which status to which?
const REQUEST_TRANSITIONS = {
  accepted: { by: 'seller', from: ['pending'] },
  declined: { by: 'seller', from: ['pending'] },
  cancelled: { by: 'buyer', from: ['pending', 'accepted'] },
};

function canChangeRequestStatus(request, userId, newStatus) {
  const rule = REQUEST_TRANSITIONS[newStatus];
  if (!rule) {
    return deny(400, 'VALIDATION_ERROR', 'status must be one of: accepted, declined, cancelled.');
  }
  const role = request.sellerId === userId ? 'seller' : request.buyerId === userId ? 'buyer' : null;
  if (!role) return deny(403, 'NOT_REQUEST_PARTICIPANT', 'This request does not belong to you.');
  if (role !== rule.by) {
    return deny(403, 'ACTION_NOT_ALLOWED', `Only the ${rule.by} can mark a request as ${newStatus}.`);
  }
  if (!rule.from.includes(request.status)) {
    return deny(409, 'INVALID_STATUS_CHANGE', `A ${request.status} request cannot be ${newStatus}.`);
  }
  return OK;
}

// Messages can only be sent while the deal is still open.
function isThreadOpen(requestStatus) {
  return ACTIVE_REQUEST_STATUSES.includes(requestStatus);
}

// ---------------------------------------------------------------------
// Reports and moderation (Service C creates, Service A reviews)
// ---------------------------------------------------------------------

function canReport(listing, reporterId) {
  if (!listing || listing.status === 'removed') return deny(404, 'LISTING_NOT_FOUND', 'Listing not found.');
  if (listing.sellerId === reporterId) return deny(403, 'OWN_LISTING', 'You cannot report your own listing.');
  return OK;
}

// Auto-moderation: enough DIFFERENT students reported it -> hide it until an admin looks.
function shouldAutoHide(openReportCount, threshold, listingStatus) {
  return openReportCount >= threshold && (listingStatus === 'available' || listingStatus === 'reserved');
}

function canApplyReportAction(action, listingStatus, sellerRole) {
  if (!REPORT_ACTIONS.includes(action)) {
    return deny(400, 'VALIDATION_ERROR', `action must be one of: ${REPORT_ACTIONS.join(', ')}.`);
  }
  if (action === 'hide' && !['available', 'reserved', 'hidden'].includes(listingStatus)) {
    return deny(409, 'INVALID_STATUS_CHANGE', `A ${listingStatus} listing cannot be hidden.`);
  }
  if (action === 'remove' && listingStatus === 'removed') {
    return deny(409, 'ALREADY_REMOVED', 'This listing is already removed.');
  }
  if (action === 'suspend' && sellerRole === 'admin') {
    return deny(409, 'CANNOT_SUSPEND_ADMIN', 'Administrators cannot be suspended.');
  }
  return OK;
}

module.exports = {
  LISTING_STATUSES, CATEGORIES, CONDITIONS, REPORT_REASONS, REPORT_ACTIONS, ACTIVE_REQUEST_STATUSES,
  canView, canEdit, canDelete, canMarkSold, canCreateListing,
  canRequest, canChangeRequestStatus, isThreadOpen,
  canReport, shouldAutoHide, canApplyReportAction,
};
