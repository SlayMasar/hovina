-- Monthly plans that are live: when each one is paid until, so the team is reminded before it runs out.
-- The team marks a client live and records monthly payments by WhatsApp ("live 0771234567", "paid 0771234567").
CREATE TABLE IF NOT EXISTS subscriptions (
  phone TEXT PRIMARY KEY,         -- the client's chat number (2637...)
  plan TEXT NOT NULL,             -- plan id, e.g. 'sales', or 'custom'
  monthly REAL NOT NULL,          -- USD a month
  live_at INTEGER NOT NULL,       -- when it went live (ms)
  paid_until INTEGER NOT NULL,    -- the month runs out at this time (ms)
  reminded_soon INTEGER,          -- the paid_until value the "ends in 3 days" note was sent for
  reminded_due INTEGER,           -- the paid_until value the "ends today" note was sent for
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS subscriptions_paid_until ON subscriptions (paid_until);
