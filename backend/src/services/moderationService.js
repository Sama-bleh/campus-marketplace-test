// =====================================================================
// SHARED STATE CHANGES used by several services.
// This file is where the three services meet:
//   - Service A (admin)   hides/removes listings and suspends users
//   - Service C (reports) auto-hides listings
//   - Suspending a user (A) hides their listings (B) and cancels their requests (C)
//
// Each function is ONE SQL statement (with CTEs) or ONE transaction, so the
// database is never left half-updated (e.g. listing hidden but request still active).
// =====================================================================
const { getSql } = require('../db');
const { mapListing, mapUser } = require('../db/mappers');

// Hide a listing and cancel any active request on it (a buyer cannot keep
// negotiating for an item that is hidden for moderation).
async function hideListing(listingId, reason) {
  const sql = getSql();
  const rows = await sql`
    WITH hidden AS (
      UPDATE listings SET status = 'hidden', hidden_reason = ${reason}, updated_at = now()
      WHERE id = ${listingId} AND status IN ('available', 'reserved')
      RETURNING *
    ), cancelled AS (
      UPDATE requests SET status = 'cancelled', updated_at = now()
      WHERE listing_id IN (SELECT id FROM hidden) AND status IN ('pending', 'accepted')
      RETURNING id
    )
    SELECT hidden.*, (SELECT count(*) FROM cancelled) AS cancelled_requests FROM hidden`;
  return rows[0] ? { listing: mapListing(rows[0]), cancelledRequests: Number(rows[0].cancelled_requests) } : null;
}

// Restore a hidden listing to available (used when reports are dismissed or a user is reactivated).
async function restoreListing(listingId) {
  const sql = getSql();
  const rows = await sql`
    UPDATE listings SET status = 'available', hidden_reason = NULL, updated_at = now()
    WHERE id = ${listingId} AND status = 'hidden'
    RETURNING *`;
  return mapListing(rows[0]);
}

// Admin removal: final. Active requests are cancelled.
async function removeListing(listingId) {
  const sql = getSql();
  const rows = await sql`
    WITH removed AS (
      UPDATE listings SET status = 'removed', updated_at = now()
      WHERE id = ${listingId} AND status <> 'removed'
      RETURNING *
    ), cancelled AS (
      UPDATE requests SET status = 'cancelled', updated_at = now()
      WHERE listing_id IN (SELECT id FROM removed) AND status IN ('pending', 'accepted')
      RETURNING id
    )
    SELECT removed.* FROM removed`;
  return mapListing(rows[0]);
}

// Suspend a user. In ONE transaction:
//  1. mark the account suspended (login and existing tokens stop working),
//  2. cancel every active request they are part of (as buyer or seller),
//  3. hide their available/reserved listings (reason 'suspension'),
//  4. release any OTHER seller's listing that was reserved by this user.
async function suspendUser(userId, reason) {
  const sql = getSql();
  const results = await sql.transaction([
    sql`UPDATE users SET status = 'suspended', suspended_reason = ${reason}, updated_at = now()
        WHERE id = ${userId} AND role <> 'admin' RETURNING *`,
    sql`UPDATE requests SET status = 'cancelled', updated_at = now()
        WHERE status IN ('pending', 'accepted') AND (buyer_id = ${userId} OR seller_id = ${userId})
        RETURNING id`,
    sql`UPDATE listings SET status = 'hidden', hidden_reason = 'suspension', updated_at = now()
        WHERE seller_id = ${userId} AND status IN ('available', 'reserved')
        RETURNING id`,
    sql`UPDATE listings l SET status = 'available', updated_at = now()
        WHERE l.status = 'reserved'
          AND NOT EXISTS (SELECT 1 FROM requests r WHERE r.listing_id = l.id AND r.status IN ('pending', 'accepted'))
        RETURNING id`,
  ]);
  return {
    user: mapUser(results[0][0]),
    cancelledRequests: results[1].length,
    hiddenListings: results[2].length,
    releasedListings: results[3].length,
  };
}

// Reactivate: account active again, and ONLY the listings that were hidden
// because of the suspension come back (listings hidden for reports stay hidden).
async function reactivateUser(userId) {
  const sql = getSql();
  const results = await sql.transaction([
    sql`UPDATE users SET status = 'active', suspended_reason = NULL, updated_at = now()
        WHERE id = ${userId} RETURNING *`,
    sql`UPDATE listings SET status = 'available', hidden_reason = NULL, updated_at = now()
        WHERE seller_id = ${userId} AND status = 'hidden' AND hidden_reason = 'suspension'
        RETURNING id`,
  ]);
  return { user: mapUser(results[0][0]), restoredListings: results[1].length };
}

module.exports = { hideListing, restoreListing, removeListing, suspendUser, reactivateUser };
