-- Hovina WhatsApp bot + team inbox (hovina.co.zw/Ctrl)
CREATE TABLE IF NOT EXISTS contacts (
  phone TEXT PRIMARY KEY,
  name TEXT,
  mode TEXT NOT NULL DEFAULT 'bot',          -- 'bot' or 'human' (a person is handling the chat)
  human_until INTEGER NOT NULL DEFAULT 0,    -- human mode ends at this time (ms) unless a person keeps replying
  handover_at INTEGER NOT NULL DEFAULT 0,
  last_human_at INTEGER NOT NULL DEFAULT 0,  -- last message a person sent from the inbox
  ack_sent INTEGER NOT NULL DEFAULT 0,       -- the one "someone will reply" note for this handover was sent
  welcomed_at INTEGER NOT NULL DEFAULT 0,
  unknown_at INTEGER NOT NULL DEFAULT 0,
  unknown_count INTEGER NOT NULL DEFAULT 0,
  lead INTEGER NOT NULL DEFAULT 0,
  interest TEXT,
  source TEXT,
  status TEXT NOT NULL DEFAULT 'open',       -- 'open' or 'done'
  unread INTEGER NOT NULL DEFAULT 0,
  last_at INTEGER NOT NULL DEFAULT 0,
  last_dir TEXT,
  last_text TEXT,
  last_in_at INTEGER NOT NULL DEFAULT 0,
  alert_at INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS contacts_last ON contacts(last_at DESC);

CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  phone TEXT NOT NULL,
  dir TEXT NOT NULL,                         -- 'in' or 'out'
  by TEXT NOT NULL,                          -- 'customer', 'bot' or 'team'
  kind TEXT NOT NULL DEFAULT 'text',
  body TEXT,
  media_id TEXT,
  wa_id TEXT,
  status TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS messages_phone ON messages(phone, id);
CREATE INDEX IF NOT EXISTS messages_wa ON messages(wa_id);

CREATE TABLE IF NOT EXISTS seen (wa_id TEXT PRIMARY KEY, at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, phone TEXT NOT NULL, expires_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS login_links (token TEXT PRIMARY KEY, phone TEXT NOT NULL, expires_at INTEGER NOT NULL);
