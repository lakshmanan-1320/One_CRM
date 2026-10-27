-- MASTER DATABASE MIGRATION: 051
-- Purpose: Company logo for each client (tenant).
--
-- Set by the Super Admin (Create / Edit Client) or by the client's own Client
-- Admin (Settings -> Company Profile). The file lives in uploads/branding/ and
-- is served at GET /api/branding/:tenantId/logo.

ALTER TABLE tenants
    ADD COLUMN IF NOT EXISTS logo_path VARCHAR(255);
