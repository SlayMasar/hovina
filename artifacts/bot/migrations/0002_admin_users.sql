-- Hovina admin: real accounts (email + password) for the owner and team members, each with a list of permissions.
CREATE TABLE IF NOT EXISTS admin_users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,              -- stored lower-case
  phone TEXT,                              -- WhatsApp number (digits), for alerts and the "login" link
  password_hash TEXT,                      -- pbkdf2$iterations$salt$hash; NULL until they accept the invite
  role TEXT NOT NULL DEFAULT 'member',     -- 'owner' (everything, cannot be removed) or 'member'
  perms TEXT NOT NULL DEFAULT '[]',        -- JSON list of permission keys (src/auth.ts PERMISSIONS)
  is_active INTEGER NOT NULL DEFAULT 1,
  invite_token TEXT,                       -- one-time link to set a password (invite or reset)
  invite_expires INTEGER NOT NULL DEFAULT 0,
  created_by INTEGER,
  created_at INTEGER NOT NULL,
  last_login_at INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS admin_users_invite ON admin_users(invite_token);

CREATE TABLE IF NOT EXISTS login_attempts (
  key TEXT NOT NULL,                       -- email or IP
  at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS login_attempts_key ON login_attempts(key, at);

-- Sessions now belong to an account (the old phone-only sessions are dropped).
DROP TABLE IF EXISTS sessions;
CREATE TABLE sessions (token TEXT PRIMARY KEY, user_id INTEGER NOT NULL, expires_at INTEGER NOT NULL, created_at INTEGER NOT NULL DEFAULT 0, ua TEXT);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
