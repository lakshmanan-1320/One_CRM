-- Migration: 027_allow_zero_workload_and_default_managers.sql
-- Allow max_workload >= 0 so managers / supervisory staff can have 0 capacity
-- and default managers to Ineligible (is_eligible_for_assignment = false, max_workload = 0)

ALTER TABLE platform_department_members
  DROP CONSTRAINT IF EXISTS platform_department_members_max_workload_check;

ALTER TABLE platform_department_members
  ADD CONSTRAINT platform_department_members_max_workload_check
  CHECK (max_workload >= 0 AND max_workload <= 100);

-- Update all existing platform users with role = 'manager' to Ineligible and 0 max workload
UPDATE platform_department_members
SET is_eligible_for_assignment = false,
    max_workload = 0,
    updated_at = NOW()
WHERE platform_user_id IN (
  SELECT platform_user_id FROM platform_users WHERE role = 'manager'
);
