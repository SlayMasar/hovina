-- AI replies: a daily total (spending cap) and a per-chat count (so nobody chats with the bot all day).
CREATE TABLE IF NOT EXISTS ai_usage (day TEXT PRIMARY KEY, n INTEGER NOT NULL DEFAULT 0);
ALTER TABLE contacts ADD COLUMN ai_day TEXT;
ALTER TABLE contacts ADD COLUMN ai_n INTEGER NOT NULL DEFAULT 0;
