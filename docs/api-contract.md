# API Contract — Campus Marketplace

Base URL: local `http://localhost:3000` · Floci `http://<API_ID>.execute-api.localhost.floci.io:4566`

**Conventions**
- JSON in, JSON out. Field names in camelCase. Ids are UUIDs.
- Protected routes need `Authorization: Bearer <JWT>` (from register/login, valid 2 h).
- Every error has the same shape:
  `{ "error": { "code": "LISTING_RESERVED", "message": "…", "details": { "field": "…" } } }`
- Common errors on every protected route: **401** `AUTH_REQUIRED` / `INVALID_TOKEN` / `TOKEN_EXPIRED`,
  **403** `ACCOUNT_SUSPENDED`, **400** `INVALID_JSON`, **413** `PAYLOAD_TOO_LARGE` (>100 KB), **500** `INTERNAL_ERROR`.
- A path that is not in this list → **404** `{"message":"Not Found"}` from API Gateway (Lambda never runs).

---

## Service A — Accounts and Moderation (Sama) · Lambda `campus-accounts-api`

| # | Method & path | Who | Sends | Validates | Success | Errors |
|---|---|---|---|---|---|---|
| A1 | `POST /api/auth/register` | anyone | header `X-Turnstile-Token`; body `{name, email, password, phone?, faculty?}` | Turnstile token with Cloudflare; name 2–80; university e-mail domain; password 8–72 with letter+digit; phone format | **201** `{user, token}` | 400 VALIDATION_ERROR, 403 BOT_CHECK_FAILED, 409 EMAIL_TAKEN, 429 TOO_MANY_REQUESTS, 502 BOT_CHECK_UNAVAILABLE |
| A2 | `POST /api/auth/login` | anyone | `{email, password}` | e-mail format, password present; bcrypt compare | **200** `{user, token}` | 400, 401 INVALID_CREDENTIALS, 403 ACCOUNT_SUSPENDED, 429 |
| A3 | `GET /api/users/me` | logged in | – | token + account active | **200** profile + `stats {activeListings, soldListings}` | 401, 403 |
| A4 | `PATCH /api/users/me` | logged in | any of `{name, phone, faculty}` | only these fields; lengths/format | **200** updated user | 400, 401 |
| A5 | `PATCH /api/users/me/password` | logged in | `{currentPassword, newPassword}` | current password correct; new is strong and different | **200** `{message}` | 400, 401 INVALID_CREDENTIALS, 409 SAME_PASSWORD |
| A6 | `GET /api/admin/stats` | admin | – | role admin | **200** counts (users, listings by status, open reports, active requests) | 401, 403 FORBIDDEN |
| A7 | `GET /api/admin/reports?status=open` | admin | status `open\|actioned\|dismissed` | status value | **200** reports with listing, seller, reporter, open report count | 400, 401, 403 |
| A8 | `PATCH /api/admin/reports/:id` | admin | `{action: dismiss\|hide\|remove\|suspend, note?}` | UUID; action; report still open; listing state allows action; seller not admin | **200** `{report, …outcome}` | 400, 401, 403, 404 REPORT_NOT_FOUND, 409 REPORT_ALREADY_REVIEWED / INVALID_STATUS_CHANGE / CANNOT_SUSPEND_ADMIN |
| A9 | `GET /api/admin/users?q=&status=` | admin | search text, status | lengths, status value | **200** users with listing count, upheld reports | 400, 401, 403 |
| A10 | `PATCH /api/admin/users/:id/status` | admin | `{status: suspended\|active, reason}` | UUID; reason 5–300 when suspending; not self; not admin; status changes | **200** `{user, hiddenListings, cancelledRequests …}` | 400, 401, 403, 404 USER_NOT_FOUND, 409 |

**Business logic (not CRUD):** university-only registration, bot protection, timing-safe login, rate limiting,
suspension **cascade** (hide seller's listings, cancel their requests, release listings they reserved),
reactivation restores only suspension-hidden listings, one admin decision closes all reports of a listing,
dismissing the last report restores an auto-hidden listing.

## Service B — Listings and Search (Marvel) · Lambda `campus-listings-api`

| # | Method & path | Who | Sends | Validates | Success | Errors |
|---|---|---|---|---|---|---|
| B1 | `POST /api/uploads/signatures` | logged in | – | – | **201** `{cloudName, apiKey, timestamp, folder, signature, …}` | 401, 500 IMAGE_SERVICE_NOT_CONFIGURED |
| B2 | `POST /api/listings` | logged in | `{title, description, price, category, condition, images:[{url, publicId}]}` | title 3–100, description 10–2000, price 0–1 000 000 (2 decimals), category/condition lists, 1–5 images **verified with Cloudinary** (own folder, format, ≤5 MB), max 10 active listings | **201** listing + `Location` header | 400, 401, 409 LISTING_LIMIT_REACHED, 413 IMAGE_TOO_LARGE, 415 UNSUPPORTED_IMAGE_TYPE, 502 IMAGE_SERVICE_UNAVAILABLE |
| B3 | `GET /api/listings?q=&category=&condition=&minPrice=&maxPrice=&sort=&page=&limit=` | logged in | query | lengths, lists, numbers ≥0, min ≤ max, sort `newest\|oldest\|price_asc\|price_desc`, limit ≤ 50 | **200** `{items, page, limit, total, totalPages}` (only available/reserved, active sellers) | 400, 401 |
| B4 | `GET /api/listings/mine` | logged in | – | – | **200** own listings + request count | 401 |
| B5 | `GET /api/listings/:id` | logged in | – | UUID; hidden/removed → 404 unless owner/admin | **200** listing + seller (+ `activeRequest` for owner) | 400, 401, 404 LISTING_NOT_FOUND |
| B6 | `PUT /api/listings/:id` | owner | full listing body | same as B2; only while **available** | **200** listing (removed photos deleted from Cloudinary) | 400, 401, 403 NOT_LISTING_OWNER, 404, 409 LISTING_NOT_EDITABLE / LISTING_CHANGED, 413, 415, 502 |
| B7 | `PATCH /api/listings/:id/status` | owner | `{status: "sold"}` | from available, or reserved with an **accepted** request | **200** listing + `completedRequests` | 400, 401, 403, 404, 409 REQUEST_PENDING / ALREADY_SOLD |
| B8 | `DELETE /api/listings/:id` | owner | – | not reserved, not under moderation | **204** (photos deleted from Cloudinary) | 400, 401, 403, 404, 409 LISTING_RESERVED / LISTING_UNDER_MODERATION |

**Business logic:** status workflow, active-listing limit, edit lock while reserved, sold completes the
accepted request (Service C), server-side image verification via Cloudinary Admin API, search excludes
hidden/sold/suspended sellers, SQL-injection-safe dynamic search with pagination.

## Service C — Requests, Messaging and Reports (Mostafa) · Lambda `campus-requests-api`

| # | Method & path | Who | Sends | Validates | Success | Errors |
|---|---|---|---|---|---|---|
| C1 | `POST /api/requests` | logged in, not seller | `{listingId, message}` | UUID; message 1–1000; listing exists & visible; not own; **available** — reservation is atomic | **201** request (listing becomes **reserved**) | 400, 401, 403 OWN_LISTING, 404, 409 LISTING_RESERVED |
| C2 | `GET /api/requests?type=sent\|received&status=` | logged in | query | type/status lists | **200** list with listing, buyer, seller | 400, 401 |
| C3 | `GET /api/requests/:id` | buyer or seller | – | UUID; participant | **200** request | 400, 401, 403 NOT_REQUEST_PARTICIPANT, 404 |
| C4 | `PATCH /api/requests/:id/status` | seller: accepted/declined · buyer: cancelled | `{status}` | allowed transition for this role | **200** request (declined/cancelled → listing **available**) | 400, 401, 403 ACTION_NOT_ALLOWED, 404, 409 INVALID_STATUS_CHANGE |
| C5 | `GET /api/requests/:id/messages` | buyer or seller | – | participant | **200** messages (oldest first) | 400, 401, 403, 404 |
| C6 | `POST /api/requests/:id/messages` | buyer or seller | `{body}` | 1–1000 chars; thread open (pending/accepted) | **201** message | 400, 401, 403, 404, 409 THREAD_CLOSED |
| C7 | `POST /api/reports` | logged in, not seller | `{listingId, reason, note?}` | reason list; note required for "other"; one open report per user per listing | **201** `{report, openReports, autoHidden}` | 400, 401, 403 OWN_LISTING, 404, 409 ALREADY_REPORTED |

**Business logic:** atomic reservation (no double booking, DB unique index as safety net), role-based
request transitions, closed threads, privacy of conversations, **auto-moderation** (3 different reporters →
listing hidden until an admin decides), events published to SQS.

## Data model

```
users 1───* listings 1───* requests 1───* messages
  │            │  1            ▲
  │            └───* reports   │ buyer_id, seller_id → users
  └── reporter_id, reviewed_by → users
```

| Entity | Key columns | Used by (C R U D S) |
|---|---|---|
| users | id, name, email (unique), password_hash, role, status | A: C R U · B/C: R (joins) |
| listings | id, seller_id→users, title, price, category, condition, images JSONB, status, hidden_reason | B: C R U D Search · A: U (hide/remove) · C: U (reserve/release) |
| requests | id, listing_id, buyer_id, seller_id, status | C: C R U · B: U (complete) · A: U (cancel on suspension) |
| messages | id, request_id, sender_id, body | C: C R |
| reports | id, listing_id, reporter_id, reason, status, action, reviewed_by | C: C · A: R U |

## Events published to SQS (`campus-marketplace-events`)

`ListingCreated`, `ListingSold`, `RequestCreated`, `RequestStatusChanged`, `MessageSent`, `ReportCreated`,
`ListingAutoHidden`, `ReportReviewed`, `UserSuspended`, `UserReactivated` — body
`{type, payload, occurredAt}`. Every event is also written to CloudWatch Logs as an `AUDIT` line.
