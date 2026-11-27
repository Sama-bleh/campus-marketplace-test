// SERVICE A - Moderation: dashboard stats, report queue, report review, user management.
const { getSql } = require('../db');
const { mapReport, mapUser } = require('../db/mappers');
const { notFound, conflict } = require('../utils/AppError');
const { canApplyReportAction } = require('../rules/marketplaceRules');
const { enforce } = require('../rules/enforce');
const moderation = require('./moderationService');
const { publishEvent } = require('../utils/events');
const { escapeLike } = require('../utils/validators');

async function getStats() {
  const sql = getSql();
  const rows = await sql`
    SELECT
      (SELECT count(*) FROM users)                                  AS users,
      (SELECT count(*) FROM users WHERE status = 'suspended')       AS suspended_users,
      (SELECT count(*) FROM listings WHERE status = 'available')    AS available_listings,
      (SELECT count(*) FROM listings WHERE status = 'reserved')     AS reserved_listings,
      (SELECT count(*) FROM listings WHERE status = 'sold')         AS sold_listings,
      (SELECT count(*) FROM listings WHERE status = 'hidden')       AS hidden_listings,
      (SELECT count(*) FROM reports  WHERE status = 'open')         AS open_reports,
      (SELECT count(*) FROM requests WHERE status IN ('pending','accepted')) AS active_requests`;
  const r = rows[0];
  return Object.fromEntries(
    Object.entries({
      users: r.users, suspendedUsers: r.suspended_users, availableListings: r.available_listings,
      reservedListings: r.reserved_listings, soldListings: r.sold_listings, hiddenListings: r.hidden_listings,
      openReports: r.open_reports, activeRequests: r.active_requests,
    }).map(([key, value]) => [key, Number(value)]),
  );
}

// The moderation queue. Oldest first (first come, first served), with how many
// open reports the same listing has, so admins can see the worst cases.
async function listReports(status) {
  const sql = getSql();
  const rows = await sql`
    SELECT r.*, l.title AS listing_title, l.status AS listing_status, l.seller_id,
           s.name AS seller_name, s.status AS seller_status, rep.name AS reporter_name,
           (SELECT count(*) FROM reports r2 WHERE r2.listing_id = r.listing_id AND r2.status = 'open') AS open_report_count
    FROM reports r
    JOIN listings l ON l.id = r.listing_id
    JOIN users s   ON s.id = l.seller_id
    JOIN users rep ON rep.id = r.reporter_id
    WHERE r.status = ${status}
    ORDER BY r.created_at ASC
    LIMIT 200`;
  return rows.map(mapReport);
}

// Review one report. The action affects the LISTING (Service B), the SELLER (Service A)
// and active REQUESTS (Service C) - this is the integration point of all three services.
async function reviewReport(reportId, adminId, action, adminNote) {
  const sql = getSql();
  const rows = await sql`
    SELECT r.*, l.status AS listing_status, l.hidden_reason, l.seller_id, s.role AS seller_role
    FROM reports r JOIN listings l ON l.id = r.listing_id JOIN users s ON s.id = l.seller_id
    WHERE r.id = ${reportId}`;
  const report = rows[0];
  if (!report) throw notFound('REPORT_NOT_FOUND', 'Report not found.');
  if (report.status !== 'open') throw conflict('REPORT_ALREADY_REVIEWED', 'This report has already been reviewed.');
  enforce(canApplyReportAction(action, report.listing_status, report.seller_role));

  const outcome = {};
  if (action === 'dismiss') {
    await sql`UPDATE reports SET status = 'dismissed', action = 'dismiss', admin_note = ${adminNote || null},
              reviewed_by = ${adminId}, reviewed_at = now() WHERE id = ${reportId}`;
    // If the listing was auto-hidden by reports and no open reports are left, bring it back.
    const left = await sql`SELECT count(*) AS n FROM reports WHERE listing_id = ${report.listing_id} AND status = 'open'`;
    if (report.listing_status === 'hidden' && report.hidden_reason === 'reports' && Number(left[0].n) === 0) {
      outcome.listing = await moderation.restoreListing(report.listing_id);
      outcome.listingRestored = true;
    }
  } else {
    if (action === 'hide' && report.listing_status !== 'hidden') {
      outcome.hidden = await moderation.hideListing(report.listing_id, 'admin');
    }
    if (action === 'hide' && report.listing_status === 'hidden') {
      // Already hidden automatically: make the admin decision permanent.
      await sql`UPDATE listings SET hidden_reason = 'admin', updated_at = now() WHERE id = ${report.listing_id}`;
    }
    if (action === 'remove') outcome.listing = await moderation.removeListing(report.listing_id);
    if (action === 'suspend') {
      outcome.suspension = await moderation.suspendUser(report.seller_id, `Report ${reportId}: ${report.reason}`);
    }
    // One decision closes ALL open reports about this listing.
    const closed = await sql`
      UPDATE reports SET status = 'actioned', action = ${action}, admin_note = ${adminNote || null},
             reviewed_by = ${adminId}, reviewed_at = now()
      WHERE listing_id = ${report.listing_id} AND status = 'open'
      RETURNING id`;
    outcome.closedReports = closed.length;
  }

  await publishEvent('ReportReviewed', { reportId, adminId, action, listingId: report.listing_id });
  const updated = await sql`SELECT * FROM reports WHERE id = ${reportId}`;
  return { report: mapReport(updated[0]), ...outcome };
}

async function listUsers({ q, status }) {
  const sql = getSql();
  const search = q ? `%${escapeLike(q)}%` : null;
  const rows = await sql`
    SELECT u.*,
      (SELECT count(*) FROM listings l WHERE l.seller_id = u.id) AS listing_count,
      (SELECT count(*) FROM reports r JOIN listings l ON l.id = r.listing_id
        WHERE l.seller_id = u.id AND r.status = 'actioned') AS upheld_reports
    FROM users u
    WHERE (${search}::text IS NULL OR u.name ILIKE ${search} OR u.email ILIKE ${search})
      AND (${status || null}::text IS NULL OR u.status = ${status || null})
    ORDER BY u.created_at DESC
    LIMIT 100`;
  return rows.map((row) => ({
    ...mapUser(row),
    listingCount: Number(row.listing_count),
    upheldReports: Number(row.upheld_reports),
  }));
}

async function setUserStatus(targetId, adminId, status, reason) {
  const sql = getSql();
  const rows = await sql`SELECT * FROM users WHERE id = ${targetId}`;
  const target = rows[0];
  if (!target) throw notFound('USER_NOT_FOUND', 'User not found.');
  if (target.id === adminId) throw conflict('CANNOT_CHANGE_SELF', 'You cannot change your own account status.');
  if (target.role === 'admin') throw conflict('CANNOT_SUSPEND_ADMIN', 'Administrators cannot be suspended.');
  if (target.status === status) throw conflict('STATUS_UNCHANGED', `This user is already ${status}.`);

  if (status === 'suspended') {
    const result = await moderation.suspendUser(targetId, reason);
    await publishEvent('UserSuspended', { userId: targetId, adminId, hiddenListings: result.hiddenListings });
    return result;
  }
  const result = await moderation.reactivateUser(targetId);
  await publishEvent('UserReactivated', { userId: targetId, adminId, restoredListings: result.restoredListings });
  return result;
}

module.exports = { getStats, listReports, reviewReport, listUsers, setUserStatus };
