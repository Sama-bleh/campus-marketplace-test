// Converts database rows (snake_case) into the JSON shape of the API contract (camelCase).
// Keeping this in one place means the database can change without breaking the frontend.

const toIso = (value) => (value instanceof Date ? value.toISOString() : value);

function mapUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    phone: row.phone,
    faculty: row.faculty,
    role: row.role,
    status: row.status,
    suspendedReason: row.suspended_reason ?? undefined,
    createdAt: toIso(row.created_at),
  };
}

function mapListing(row) {
  if (!row) return null;
  return {
    id: row.id,
    sellerId: row.seller_id,
    title: row.title,
    description: row.description,
    price: Number(row.price), // NUMERIC arrives as a string ("150.00")
    category: row.category,
    condition: row.condition,
    images: row.images || [],
    status: row.status,
    hiddenReason: row.hidden_reason ?? undefined,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
    ...(row.seller_name !== undefined && {
      seller: { id: row.seller_id, name: row.seller_name, faculty: row.seller_faculty },
    }),
  };
}

function mapRequest(row) {
  if (!row) return null;
  return {
    id: row.id,
    listingId: row.listing_id,
    buyerId: row.buyer_id,
    sellerId: row.seller_id,
    status: row.status,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
    ...(row.listing_title !== undefined && {
      listing: {
        id: row.listing_id,
        title: row.listing_title,
        price: Number(row.listing_price),
        status: row.listing_status,
        image: row.listing_image || null,
      },
    }),
    ...(row.buyer_name !== undefined && { buyer: { id: row.buyer_id, name: row.buyer_name } }),
    ...(row.seller_name !== undefined && { seller: { id: row.seller_id, name: row.seller_name } }),
  };
}

function mapMessage(row) {
  return {
    id: row.id,
    requestId: row.request_id,
    senderId: row.sender_id,
    senderName: row.sender_name,
    body: row.body,
    createdAt: toIso(row.created_at),
  };
}

function mapReport(row) {
  if (!row) return null;
  return {
    id: row.id,
    listingId: row.listing_id,
    reporterId: row.reporter_id,
    reason: row.reason,
    note: row.note,
    status: row.status,
    action: row.action ?? undefined,
    adminNote: row.admin_note ?? undefined,
    reviewedBy: row.reviewed_by ?? undefined,
    reviewedAt: toIso(row.reviewed_at) ?? undefined,
    createdAt: toIso(row.created_at),
    ...(row.listing_title !== undefined && {
      listing: {
        id: row.listing_id,
        title: row.listing_title,
        status: row.listing_status,
        sellerId: row.seller_id,
        sellerName: row.seller_name,
        sellerStatus: row.seller_status,
        openReportCount: row.open_report_count !== undefined ? Number(row.open_report_count) : undefined,
      },
    }),
    ...(row.reporter_name !== undefined && { reporterName: row.reporter_name }),
  };
}

module.exports = { mapUser, mapListing, mapRequest, mapMessage, mapReport };
