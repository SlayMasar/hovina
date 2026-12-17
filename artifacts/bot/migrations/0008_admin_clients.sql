-- Admin: clients, payments recorded by hand, monthly fees paid in the chat, notes, blocking, client reminders.
ALTER TABLE payments ADD COLUMN kind TEXT NOT NULL DEFAULT 'setup';      -- setup | monthly | other
ALTER TABLE payments ADD COLUMN method TEXT NOT NULL DEFAULT 'pesepay';  -- pesepay | ecocash | cash | bank | other
ALTER TABLE payments ADD COLUMN note TEXT;
ALTER TABLE payments ADD COLUMN recorded_by TEXT;                        -- who recorded it by hand (admin name or team number)
ALTER TABLE contacts ADD COLUMN pay_kind TEXT;                           -- 'monthly' while paying a monthly fee in the chat
ALTER TABLE contacts ADD COLUMN notes TEXT;                              -- the team's private notes about this client
ALTER TABLE contacts ADD COLUMN blocked INTEGER NOT NULL DEFAULT 0;      -- 1: the bot never answers or alerts for this number
ALTER TABLE subscriptions ADD COLUMN client_reminded_at INTEGER;         -- last time the client was sent the reminder template
CREATE INDEX IF NOT EXISTS payments_created ON payments (created_at);
