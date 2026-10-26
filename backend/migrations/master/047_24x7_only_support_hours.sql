-- MASTER DATABASE MIGRATION: 047
-- Purpose: The platform offers 24/7 support only.
--   * "24×7 Support" becomes the default hours plan (created if missing).
--   * "Standard Business Hours" (seeded by 045) is removed.
-- Departments that pointed to it fall back to the default (FK is ON DELETE SET NULL).
-- Open tickets keep the calendar snapshot they started with.

INSERT INTO platform_business_hours (name, timezone, is_24x7, schedule, is_default, is_active)
SELECT '24×7 Support', 'Asia/Kolkata', true, '[]'::jsonb, false, true
WHERE NOT EXISTS (SELECT 1 FROM platform_business_hours WHERE is_24x7 AND is_active);

-- Move the default flag (unset first: only one default row is allowed).
UPDATE platform_business_hours SET is_default = false WHERE is_default AND NOT is_24x7;

UPDATE platform_business_hours
SET is_default = true
WHERE business_hours_id = (
    SELECT business_hours_id FROM platform_business_hours
    WHERE is_24x7 AND is_active
    ORDER BY created_at ASC
    LIMIT 1
)
AND NOT EXISTS (SELECT 1 FROM platform_business_hours WHERE is_default);

DELETE FROM platform_business_hours
WHERE name = 'Standard Business Hours' AND NOT is_default;
