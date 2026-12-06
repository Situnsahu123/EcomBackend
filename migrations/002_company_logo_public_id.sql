-- 002_company_logo_public_id.sql
-- Adds Cloudinary public_id tracking for company/brand logos and owner reference

ALTER TABLE brands
    ADD COLUMN IF NOT EXISTS logo_public_id TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS admin_id UUID REFERENCES admins(id) ON DELETE SET NULL;
