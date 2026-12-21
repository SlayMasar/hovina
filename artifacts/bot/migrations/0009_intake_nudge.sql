-- One reminder for people who sent BOT and never answered the business question (sent within WhatsApp's 24-hour window).
ALTER TABLE contacts ADD COLUMN intake_nudged INTEGER;   -- when the "Still there?" reminder went out
