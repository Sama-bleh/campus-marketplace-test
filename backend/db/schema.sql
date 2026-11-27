-- =====================================================================
-- Campus Marketplace - database schema (Neon Postgres)
-- Run this whole file once in the Neon Console > SQL Editor.
-- It is safe to run again: every object uses IF NOT EXISTS.
--
-- Naming: tables are plural, columns are snake_case (Postgres style).
-- The API converts them to camelCase in JSON (createdAt, sellerId ...).
-- CHECK constraints repeat the API's validation INSIDE the database,
-- so even a bug in the API can never store an invalid status.
-- =====================================================================

-- ---------------------------------------------------------------------
-- USERS  (Service A: Accounts and Moderation)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name              VARCHAR(80)  NOT NULL,
  email             VARCHAR(254) NOT NULL UNIQUE,          -- always stored lower-case
  password_hash     TEXT         NOT NULL,                 -- bcrypt hash, never the password
  phone             VARCHAR(20),
  faculty           VARCHAR(80),
  role              TEXT NOT NULL DEFAULT 'student' CHECK (role   IN ('student', 'admin')),
  status            TEXT NOT NULL DEFAULT 'active'  CHECK (status IN ('active', 'suspended')),
  suspended_reason  VARCHAR(300),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------
-- LISTINGS  (Service B: Listings and Search)
-- images is a JSON array: [{ "url": "https://res.cloudinary.com/...", "publicId": "campus-marketplace/..." }]
-- hidden_reason tells us WHY a listing is hidden, so we know whether it may be
-- restored automatically (e.g. when the seller is reactivated).
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS listings (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title          VARCHAR(100)  NOT NULL,
  description    VARCHAR(2000) NOT NULL,
  price          NUMERIC(10,2) NOT NULL CHECK (price >= 0 AND price <= 1000000),
  category       TEXT NOT NULL CHECK (category IN
                   ('electronics', 'furniture', 'books', 'notes', 'calculators', 'clothing', 'other')),
  condition      TEXT NOT NULL CHECK (condition IN ('new', 'like_new', 'good', 'fair', 'poor')),
  images         JSONB NOT NULL DEFAULT '[]'::jsonb,
  status         TEXT NOT NULL DEFAULT 'available' CHECK (status IN
                   ('available', 'reserved', 'sold', 'hidden', 'removed')),
  hidden_reason  TEXT CHECK (hidden_reason IN ('reports', 'admin', 'suspension')),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Search uses status + category + price, "My listings" uses seller_id.
CREATE INDEX IF NOT EXISTS idx_listings_search ON listings (status, category, price);
CREATE INDEX IF NOT EXISTS idx_listings_seller ON listings (seller_id);
CREATE INDEX IF NOT EXISTS idx_listings_created ON listings (created_at DESC);

-- ---------------------------------------------------------------------
-- REQUESTS  (Service C: Requests, Messaging and Reports)
-- seller_id is copied from the listing so "received requests" is one simple query.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS requests (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id  UUID NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  buyer_id    UUID NOT NULL REFERENCES users(id)    ON DELETE CASCADE,
  seller_id   UUID NOT NULL REFERENCES users(id)    ON DELETE CASCADE,
  status      TEXT NOT NULL DEFAULT 'pending' CHECK (status IN
                ('pending', 'accepted', 'declined', 'cancelled', 'completed')),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- Business rule: buyers cannot request their own listings (enforced by the DB too)
  CONSTRAINT chk_not_own_listing CHECK (buyer_id <> seller_id)
);

-- Business rule: "Reserved listings cannot be reserved again".
-- At most ONE active (pending or accepted) request per listing. If two buyers
-- click at the same millisecond, the database itself rejects the second one.
CREATE UNIQUE INDEX IF NOT EXISTS uq_one_active_request_per_listing
  ON requests (listing_id) WHERE status IN ('pending', 'accepted');

CREATE INDEX IF NOT EXISTS idx_requests_buyer  ON requests (buyer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_requests_seller ON requests (seller_id, created_at DESC);

-- ---------------------------------------------------------------------
-- MESSAGES  (Service C) - one thread per request
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS messages (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id  UUID NOT NULL REFERENCES requests(id) ON DELETE CASCADE,
  sender_id   UUID NOT NULL REFERENCES users(id)    ON DELETE CASCADE,
  body        VARCHAR(1000) NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_messages_request ON messages (request_id, created_at);

-- ---------------------------------------------------------------------
-- REPORTS  (created by Service C, reviewed by Service A)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS reports (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id   UUID NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  reporter_id  UUID NOT NULL REFERENCES users(id)    ON DELETE CASCADE,
  reason       TEXT NOT NULL CHECK (reason IN ('scam', 'prohibited', 'wrong_category', 'offensive', 'other')),
  note         VARCHAR(500),
  status       TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'actioned', 'dismissed')),
  action       TEXT CHECK (action IN ('dismiss', 'hide', 'remove', 'suspend')),
  admin_note   VARCHAR(500),
  reviewed_by  UUID REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at  TIMESTAMPTZ,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Business rule: one user can have only ONE open report on the same listing
-- (stops one angry user from auto-hiding a listing alone).
CREATE UNIQUE INDEX IF NOT EXISTS uq_one_open_report_per_user
  ON reports (listing_id, reporter_id) WHERE status = 'open';
CREATE INDEX IF NOT EXISTS idx_reports_status ON reports (status, created_at);
