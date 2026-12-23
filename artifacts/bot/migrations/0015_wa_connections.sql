-- Clients who connected their own WhatsApp number through hovina.co.zw/connect (Meta Embedded Signup).
-- token: the client's business access token, encrypted with CONNECT_KEY. pin: the two-step PIN set on registration.
CREATE TABLE IF NOT EXISTS wa_connections (
  waba_id         TEXT PRIMARY KEY,
  phone_number_id TEXT,
  business_id     TEXT,
  display_number  TEXT,
  verified_name   TEXT,
  token           TEXT NOT NULL,
  pin             TEXT,
  app_user        INTEGER NOT NULL DEFAULT 0,
  ref_phone       TEXT,
  status          TEXT NOT NULL,
  problem         TEXT,
  created_at      INTEGER NOT NULL,
  updated_at      INTEGER NOT NULL
);
