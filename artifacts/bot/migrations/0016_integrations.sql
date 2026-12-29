-- Hovina's own connections to other platforms (TikTok ads, TikTok profile, ...).
-- token / refresh: encrypted with CONNECT_KEY. extra: JSON (ad account ids, scopes, expiry).
CREATE TABLE IF NOT EXISTS integrations (
  name       TEXT PRIMARY KEY,
  token      TEXT NOT NULL,
  refresh    TEXT,
  extra      TEXT,
  updated_at INTEGER NOT NULL
);
