-- "Text BOT" intake: two questions before the chat goes to the team.
ALTER TABLE contacts ADD COLUMN intake_step TEXT;      -- 'business', 'wants' or 'wants_text' while the questions are running
ALTER TABLE contacts ADD COLUMN intake_at INTEGER NOT NULL DEFAULT 0;
ALTER TABLE contacts ADD COLUMN intake_business TEXT;  -- their own words about the business
ALTER TABLE contacts ADD COLUMN intake_wants TEXT;     -- JSON list of what the bot should do
