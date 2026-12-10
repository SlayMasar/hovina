-- "Text BOT": the plan we suggested and the one they chose from the plans catalogue.
ALTER TABLE contacts ADD COLUMN intake_plan TEXT;      -- suggested plan id, e.g. 'sales'
ALTER TABLE contacts ADD COLUMN intake_chosen TEXT;    -- plan they tapped "Choose this plan" on
