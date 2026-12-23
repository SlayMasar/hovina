-- The Click-to-WhatsApp ad someone first came from (Meta's referral: ad id, headline, text, link, media), as JSON.
ALTER TABLE contacts ADD COLUMN ad_ref TEXT;
