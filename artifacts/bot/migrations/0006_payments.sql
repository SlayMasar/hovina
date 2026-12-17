-- Paying for a chosen plan by EcoCash (Pesepay, through Mejesi's SchoolBridge service binding).
ALTER TABLE contacts ADD COLUMN pay_plan TEXT;       -- plan id being paid for, e.g. 'sales' or 'web_business'
ALTER TABLE contacts ADD COLUMN pay_amount REAL;     -- USD charged now (the setup fee)
ALTER TABLE contacts ADD COLUMN pay_phone TEXT;      -- the EcoCash number charged (2637...)
ALTER TABLE contacts ADD COLUMN pay_ref TEXT;        -- Pesepay reference of the open request
ALTER TABLE contacts ADD COLUMN pay_poll TEXT;       -- Pesepay poll url of the open request
ALTER TABLE contacts ADD COLUMN pay_at INTEGER;      -- when the request was sent
ALTER TABLE contacts ADD COLUMN paid_at INTEGER;     -- when the money arrived
ALTER TABLE contacts ADD COLUMN pay_nudged INTEGER;  -- when the team was told they tapped pay an hour ago and did not pay

CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  phone TEXT NOT NULL,
  plan TEXT NOT NULL,
  amount REAL NOT NULL,
  ecocash TEXT,
  reference TEXT,
  status TEXT NOT NULL DEFAULT 'pending',   -- pending | paid | failed | expired
  created_at INTEGER NOT NULL,
  settled_at INTEGER
);
CREATE INDEX IF NOT EXISTS payments_ref ON payments (reference);
CREATE INDEX IF NOT EXISTS payments_phone ON payments (phone, created_at);
