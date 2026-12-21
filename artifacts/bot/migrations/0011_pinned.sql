-- Chats pinned to the top of the inbox list (newest pin first).
ALTER TABLE contacts ADD COLUMN pinned_at INTEGER;
