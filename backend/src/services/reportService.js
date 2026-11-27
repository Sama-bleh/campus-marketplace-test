// SERVICE C - Reporting listings (+ automatic moderation).
const { getSql, isUniqueViolation } = require('../db');
const { mapReport } = require('../db/mappers');
const { conflict } = require('../utils/AppError');
const { setting } = require('../config');
const rules = require('../rules/marketplaceRules');
const { enforce } = require('../rules/enforce');
const listingService = require('./listingService');
const moderation = require('./moderationService');
const { publishEvent } = require('../utils/events');

async function create(reporterId, { listingId, reason, note }) {
  const listing = await listingService.findById(listingId);
  enforce(rules.canReport(listing, reporterId));

  const sql = getSql();
  let rows;
  try {
    rows = await sql`
      INSERT INTO reports (listing_id, reporter_id, reason, note)
      VALUES (${listingId}, ${reporterId}, ${reason}, ${note || null})
      RETURNING *`;
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw conflict('ALREADY_REPORTED', 'You already reported this listing. An admin will review it.');
    }
    throw error;
  }
  const report = mapReport(rows[0]);
  await publishEvent('ReportCreated', { reportId: report.id, listingId, reporterId, reason });

  // Auto-moderation: if enough DIFFERENT students have open reports on this listing,
  // hide it right away instead of waiting for an admin (it stays in the admin queue).
  const counted = await sql`
    SELECT count(DISTINCT reporter_id) AS n FROM reports WHERE listing_id = ${listingId} AND status = 'open'`;
  const openReports = Number(counted[0].n);
  const threshold = Number(setting('AUTO_HIDE_REPORT_THRESHOLD', 3));

  let autoHidden = false;
  if (rules.shouldAutoHide(openReports, threshold, listing.status)) {
    const result = await moderation.hideListing(listingId, 'reports');
    autoHidden = Boolean(result);
    if (autoHidden) await publishEvent('ListingAutoHidden', { listingId, openReports, threshold });
  }
  return { report, openReports, autoHidden };
}

module.exports = { create };
