-- When the team sends something other than the inbox's AI suggestion, we keep both,
-- and the next suggestions learn from them (newest first).
CREATE TABLE IF NOT EXISTS reply_lessons (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  phone TEXT NOT NULL,
  context TEXT NOT NULL,      -- the last few lines of the chat, as the AI saw them
  suggested TEXT NOT NULL,    -- what the AI suggested
  sent TEXT NOT NULL,         -- what the team actually sent
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS reply_lessons_new ON reply_lessons (created_at DESC);
